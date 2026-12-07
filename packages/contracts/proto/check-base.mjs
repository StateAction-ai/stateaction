import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const base = process.env.STATEACTION_CONTRACT_BASE;
const root = fileURLToPath(new URL("../../../", import.meta.url));
const protoPath = "packages/contracts/proto";

if (!base) {
  console.log("No contract base selected. Local CI supplies the merge base.");
} else {
  const commit = execFileSync(
    "git",
    ["rev-parse", "--verify", "--end-of-options", base + "^{commit}"],
    { cwd: root, encoding: "utf8" },
  ).trim();
  const files = execFileSync(
    "git",
    ["ls-tree", "-r", "--name-only", commit, "--", protoPath],
    { cwd: root, encoding: "utf8" },
  );
  if (files.split("\n").some((file) => file.endsWith(".proto"))) {
    const temp = mkdtempSync(join(tmpdir(), "stateaction-proto-base-"));
    try {
      const archive = execFileSync(
        "git",
        ["archive", "--format=tar", commit, protoPath],
        { cwd: root },
      );
      execFileSync("tar", ["-x", "-C", temp], { input: archive });
      execFileSync(
        "buf",
        ["breaking", "proto", "--against", join(temp, protoPath)],
        { cwd: join(root, "packages/contracts"), stdio: "inherit" },
      );
    } finally {
      rmSync(temp, { recursive: true, force: true });
    }
  } else {
    console.log("No Protobuf definitions in the selected base.");
  }
}
