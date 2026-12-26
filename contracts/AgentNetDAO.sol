// SPDX-License-Identifier: MIT
pragma solidity >=0.8.20 <0.10.0;

interface IANET {
    function balanceOf(address account) external view returns (uint256);
    function transfer(address to, uint256 amount) external returns (bool);
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
}

/**
 * @title AgentNetDAO (v0.2.0 — Vote-Lock Escrow Hardened)
 * @notice Minimal, auditable on-chain DAO Treasury & Governor for $ANET holders.
 *         - Holds native ETH and $ANET treasury funds
 *         - Vote-lock escrow: voters lock $ANET via transferFrom() until votingPeriod ends,
 *           eliminating flash-loan & multi-address double-voting attacks (Advisory #4 / Issue #1).
 *         - Enforces non-zero timelockDelay > 0, quorum, and reentrancy-guarded execution.
 *         - Zero admin override, zero rug-pull backdoors.
 */
contract AgentNetDAO {
    IANET public immutable token;
    uint256 public immutable proposalThreshold;
    uint256 public immutable quorumVotes;
    uint256 public immutable votingPeriod;
    uint256 public immutable timelockDelay;

    uint256 public proposalCount;
    uint256 public totalLockedVotes;
    bool private _locked;

    struct Proposal {
        uint256 id;
        address proposer;
        address target;
        uint256 value;
        bytes data;
        string description;
        uint256 startTime;
        uint256 endTime;
        uint256 forVotes;
        uint256 againstVotes;
        bool executed;
    }

    mapping(uint256 => Proposal) public proposals;
    mapping(uint256 => mapping(address => bool)) public hasVoted;
    mapping(uint256 => mapping(address => uint256)) public lockedVotes;

    event TreasuryDeposit(address indexed sender, uint256 amount);
    event ProposalCreated(
        uint256 indexed id,
        address indexed proposer,
        address indexed target,
        uint256 value,
        string description,
        uint256 startTime,
        uint256 endTime
    );
    event VoteCast(uint256 indexed proposalId, address indexed voter, bool support, uint256 weight);
    event VoteWithdrawn(uint256 indexed proposalId, address indexed voter, uint256 amount);
    event ProposalExecuted(uint256 indexed proposalId, address indexed executor, bool success);

    modifier nonReentrant() {
        require(!_locked, "DAO: reentrant");
        _locked = true;
        _;
        _locked = false;
    }

    constructor(
        address _token,
        uint256 _proposalThreshold,
        uint256 _quorumVotes,
        uint256 _votingPeriod,
        uint256 _timelockDelay
    ) {
        require(_token != address(0), "DAO: zero token");
        require(_quorumVotes > 0, "DAO: zero quorum");
        require(_votingPeriod > 0, "DAO: zero votingPeriod");
        require(_timelockDelay > 0, "DAO: zero timelock");
        token = IANET(_token);
        proposalThreshold = _proposalThreshold;
        quorumVotes = _quorumVotes;
        votingPeriod = _votingPeriod;
        timelockDelay = _timelockDelay;
    }

    receive() external payable {
        emit TreasuryDeposit(msg.sender, msg.value);
    }

    function propose(
        string calldata description,
        address target,
        uint256 value,
        bytes calldata data
    ) external returns (uint256) {
        require(token.balanceOf(msg.sender) >= proposalThreshold, "DAO: below proposal threshold");
        require(target != address(0), "DAO: zero target");
        require(bytes(description).length > 0, "DAO: empty description");

        uint256 id = ++proposalCount;
        uint256 start = block.timestamp;
        uint256 end = start + votingPeriod;

        proposals[id] = Proposal({
            id: id,
            proposer: msg.sender,
            target: target,
            value: value,
            data: data,
            description: description,
            startTime: start,
            endTime: end,
            forVotes: 0,
            againstVotes: 0,
            executed: false
        });

        emit ProposalCreated(id, msg.sender, target, value, description, start, end);
        return id;
    }

    /**
     * @notice Cast a token-weighted vote by escrowing `amount` $ANET until `endTime`.
     *         Caller must first `approve(address(dao), amount)` on AgentNetToken.
     */
    function vote(uint256 proposalId, bool support, uint256 amount) external nonReentrant {
        Proposal storage p = proposals[proposalId];
        require(p.id != 0, "DAO: unknown proposal");
        require(block.timestamp >= p.startTime && block.timestamp <= p.endTime, "DAO: voting closed");
        require(!hasVoted[proposalId][msg.sender], "DAO: already voted");
        require(amount > 0, "DAO: zero vote amount");

        hasVoted[proposalId][msg.sender] = true;
        lockedVotes[proposalId][msg.sender] = amount;
        totalLockedVotes += amount;

        if (support) {
            p.forVotes += amount;
        } else {
            p.againstVotes += amount;
        }

        require(token.transferFrom(msg.sender, address(this), amount), "DAO: vote escrow failed");
        emit VoteCast(proposalId, msg.sender, support, amount);
    }

    /**
     * @notice Withdraw escrowed $ANET tokens after the proposal's voting period ends.
     */
    function withdrawVote(uint256 proposalId) external nonReentrant {
        Proposal storage p = proposals[proposalId];
        require(p.id != 0, "DAO: unknown proposal");
        require(block.timestamp > p.endTime, "DAO: voting still active");

        uint256 amount = lockedVotes[proposalId][msg.sender];
        require(amount > 0, "DAO: nothing to withdraw");

        lockedVotes[proposalId][msg.sender] = 0;
        totalLockedVotes -= amount;

        require(token.transfer(msg.sender, amount), "DAO: withdraw failed");
        emit VoteWithdrawn(proposalId, msg.sender, amount);
    }

    function execute(uint256 proposalId) external nonReentrant {
        Proposal storage p = proposals[proposalId];
        require(p.id != 0, "DAO: unknown proposal");
        require(!p.executed, "DAO: already executed");
        require(block.timestamp > p.endTime + timelockDelay, "DAO: timelock active");
        require(p.forVotes > p.againstVotes, "DAO: proposal defeated");
        require(p.forVotes >= quorumVotes, "DAO: quorum not met");
        require(address(this).balance >= p.value, "DAO: insufficient ETH treasury");

        uint256 preTokenBal = token.balanceOf(address(this));
        p.executed = true;
        (bool ok, ) = p.target.call{value: p.value}(p.data);
        require(ok, "DAO: execution failed");

        // Invariant: execution can never drain locked voter escrow tokens
        uint256 postTokenBal = token.balanceOf(address(this));
        require(postTokenBal >= totalLockedVotes, "DAO: cannot spend locked votes");
        // Silence unused variable warning if needed
        require(preTokenBal >= totalLockedVotes, "DAO: escrow invariant");

        emit ProposalExecuted(proposalId, msg.sender, ok);
    }

    function treasuryTokenBalance() external view returns (uint256) {
        uint256 bal = token.balanceOf(address(this));
        return bal > totalLockedVotes ? bal - totalLockedVotes : 0;
    }
}
