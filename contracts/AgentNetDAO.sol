// SPDX-License-Identifier: MIT
pragma solidity >=0.8.20 <0.10.0;

interface IANET {
    function balanceOf(address account) external view returns (uint256);
    function transfer(address to, uint256 amount) external returns (bool);
}

/**
 * @title AgentNetDAO
 * @notice Minimal, auditable on-chain DAO Treasury & Governor for $ANET holders.
 *         - Holds native ETH and $ANET treasury funds
 *         - Token-weighted voting with quorum, votingPeriod, and timelockDelay
 *         - Zero admin override, zero rug-pull backdoors, reentrancy-guarded execution
 */
contract AgentNetDAO {
    IANET public immutable token;
    uint256 public immutable proposalThreshold;
    uint256 public immutable quorumVotes;
    uint256 public immutable votingPeriod;
    uint256 public immutable timelockDelay;

    uint256 public proposalCount;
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

    function vote(uint256 proposalId, bool support) external {
        Proposal storage p = proposals[proposalId];
        require(p.id != 0, "DAO: unknown proposal");
        require(block.timestamp >= p.startTime && block.timestamp <= p.endTime, "DAO: voting closed");
        require(!hasVoted[proposalId][msg.sender], "DAO: already voted");

        uint256 weight = token.balanceOf(msg.sender);
        require(weight > 0, "DAO: no voting power");

        hasVoted[proposalId][msg.sender] = true;
        if (support) {
            p.forVotes += weight;
        } else {
            p.againstVotes += weight;
        }

        emit VoteCast(proposalId, msg.sender, support, weight);
    }

    function execute(uint256 proposalId) external nonReentrant {
        Proposal storage p = proposals[proposalId];
        require(p.id != 0, "DAO: unknown proposal");
        require(!p.executed, "DAO: already executed");
        require(block.timestamp > p.endTime + timelockDelay, "DAO: timelock active");
        require(p.forVotes > p.againstVotes, "DAO: proposal defeated");
        require(p.forVotes >= quorumVotes, "DAO: quorum not met");
        require(address(this).balance >= p.value, "DAO: insufficient ETH treasury");

        p.executed = true;
        (bool ok, ) = p.target.call{value: p.value}(p.data);
        require(ok, "DAO: execution failed");

        emit ProposalExecuted(proposalId, msg.sender, ok);
    }

    function treasuryTokenBalance() external view returns (uint256) {
        return token.balanceOf(address(this));
    }
}
