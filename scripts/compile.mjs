import fs from "fs";
import path from "path";
import solc from "solc";

const contractsDir = path.resolve("/workspace/dao/contracts");
const artifactsDir = path.resolve("/workspace/dao/artifacts");
fs.mkdirSync(artifactsDir, { recursive: true });

const sources = {};
for (const file of ["AgentNetToken.sol", "AgentNetDAO.sol"]) {
  sources[file] = {
    content: fs.readFileSync(path.join(contractsDir, file), "utf8"),
  };
}

const input = {
  language: "Solidity",
  sources,
  settings: {
    optimizer: { enabled: true, runs: 200 },
    outputSelection: {
      "*": {
        "*": ["abi", "evm.bytecode.object", "evm.deployedBytecode.object"],
      },
    },
  },
};

const output = JSON.parse(solc.compile(JSON.stringify(input)));

if (output.errors) {
  const fatal = output.errors.filter((e) => e.severity === "error");
  for (const err of output.errors) {
    console.error(err.formattedMessage);
  }
  if (fatal.length > 0) process.exit(1);
}

for (const [file, contracts] of Object.entries(output.contracts)) {
  for (const [name, data] of Object.entries(contracts)) {
    if (name === "IANET") continue;
    const artifact = {
      contractName: name,
      sourceName: file,
      solcVersion: solc.version(),
      abi: data.abi,
      bytecode: "0x" + data.evm.bytecode.object,
      deployedBytecode: "0x" + data.evm.deployedBytecode.object,
    };
    const outPath = path.join(artifactsDir, `${name}.json`);
    fs.writeFileSync(outPath, JSON.stringify(artifact, null, 2));
    console.log(
      `Compiled ${name}: bytecode=${data.evm.bytecode.object.length / 2} bytes, functions=${
        data.abi.filter((x) => x.type === "function").map((x) => x.name).join(", ")
      }`
    );
  }
}
