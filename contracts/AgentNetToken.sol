// SPDX-License-Identifier: MIT
pragma solidity >=0.8.20 <0.10.0;

/**
 * @title AgentNetToken ($ANET)
 * @notice Fixed-supply, zero-backdoor ERC-20 governance token for AgentNet On-Chain DAO.
 *         - No mint() after deployment
 *         - No owner / admin privileges
 *         - No pause, blacklist, or fee-on-transfer hooks
 */
contract AgentNetToken {
    string public constant name = "AgentNet DAO Token";
    string public constant symbol = "ANET";
    uint8 public constant decimals = 18;
    uint256 public immutable totalSupply;

    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    event Transfer(address indexed from, address indexed to, uint256 value);
    event Approval(address indexed owner, address indexed spender, uint256 value);

    constructor(address initialHolder, uint256 initialSupply) {
        require(initialHolder != address(0), "ANET: zero holder");
        require(initialSupply > 0, "ANET: zero supply");
        totalSupply = initialSupply;
        balanceOf[initialHolder] = initialSupply;
        emit Transfer(address(0), initialHolder, initialSupply);
    }

    function transfer(address to, uint256 amount) external returns (bool) {
        return _transfer(msg.sender, to, amount);
    }

    function approve(address spender, uint256 amount) external returns (bool) {
        require(spender != address(0), "ANET: zero spender");
        allowance[msg.sender][spender] = amount;
        emit Approval(msg.sender, spender, amount);
        return true;
    }

    function transferFrom(address from, address to, uint256 amount) external returns (bool) {
        uint256 currentAllowance = allowance[from][msg.sender];
        require(currentAllowance >= amount, "ANET: insufficient allowance");
        unchecked {
            allowance[from][msg.sender] = currentAllowance - amount;
        }
        return _transfer(from, to, amount);
    }

    function _transfer(address from, address to, uint256 amount) internal returns (bool) {
        require(to != address(0), "ANET: zero recipient");
        uint256 fromBal = balanceOf[from];
        require(fromBal >= amount, "ANET: insufficient balance");
        unchecked {
            balanceOf[from] = fromBal - amount;
            balanceOf[to] += amount;
        }
        emit Transfer(from, to, amount);
        return true;
    }
}
