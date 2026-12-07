import { execFileSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const [mode, language = "all", ...extra] = process.argv.slice(2);
if (
  !["generate", "check"].includes(mode) ||
  !["all", "ts", "dart", "python"].includes(language) ||
  extra.length
) {
  throw new Error("Usage: generate.mjs generate|check [all|ts|dart|python]");
}

const root = fileURLToPath(new URL("../", import.meta.url));
const dartToolchain = JSON.parse(
  readFileSync(
    new URL("../../../config/mobile-toolchain.json", import.meta.url),
    "utf8",
  ),
);
const output = mkdtempSync(join(tmpdir(), "stateaction-proto-"));

function run(command, args, options = {}) {
  return execFileSync(command, args, {
    cwd: root,
    stdio: "inherit",
    ...options,
  });
}

const pythonTool = [
  "run",
  "--project",
  "python",
  "--group",
  "proto",
  "--locked",
  "--offline",
  "--no-sync",
];

function generate(plugins, destination, paths = []) {
  const tempDir = join(output, destination);
  const targetDir = join(root, destination);
  run("buf", [
    "generate",
    "proto",
    ...paths,
    "--template",
    JSON.stringify({
      version: "v2",
      plugins: plugins.map((plugin) => ({ ...plugin, out: tempDir })),
    }),
  ]);
  const python = destination.startsWith("python/");
  if (destination.startsWith("dart/")) {
    run("dart", [
      "format",
      "--language-version=" + dartToolchain.dartFormatLanguageVersion,
      tempDir,
    ]);
  }

  if (python) {
    // protoc emits absolute imports for sibling files in a flat proto root.
    for (const file of readdirSync(tempDir)) {
      const binding = join(tempDir, file);
      const source = readFileSync(binding, "utf8");
      let packaged = source.replace(
        /^import (\w+_pb2) as /gm,
        "from . import $1 as ",
      );
      // Loading a dependency registers its descriptor with the runtime pool.
      if (file.endsWith(".py"))
        packaged = packaged.replace(
          /^(from (?:\.|google\.protobuf) import \w+_pb2 as \w+)$/gm,
          "$1  # noqa: E402, F401",
        );
      if (source !== packaged) writeFileSync(binding, packaged);
    }
    const config = join(root, "python/pyproject.toml");
    run("uv", [
      ...pythonTool,
      "ruff",
      "check",
      "--config",
      config,
      "--fix",
      tempDir,
    ]);
    run("uv", [...pythonTool, "ruff", "format", "--config", config, tempDir]);
  }

  const files = readdirSync(tempDir).sort();
  if (mode === "check") {
    const committed = readdirSync(targetDir)
      .filter((file) => !python || /_pb2\.pyi?$/.test(file))
      .sort();
    if (
      files.length !== committed.length ||
      files.some((file, index) => file !== committed[index])
    ) {
      throw new Error("Generated file list differs in " + destination);
    }
  } else {
    mkdirSync(targetDir, { recursive: true });
  }
  for (const file of files) {
    const target = join(targetDir, file);
    const source = readFileSync(join(tempDir, file));
    const generated = file.endsWith(".ts")
      ? run("prettier", ["--stdin-filepath", target], {
          input: source,
          stdio: ["pipe", "pipe", "inherit"],
        })
      : source;
    if (mode === "check") {
      if (!generated.equals(readFileSync(target))) {
        throw new Error(
          "Regenerate " + join(destination, file) + " with proto:generate",
        );
      }
    } else {
      writeFileSync(target, generated);
    }
  }
}

try {
  run("buf", ["lint", "proto"]);
  if (language === "all" || language === "ts") {
    generate(
      [{ local: "protoc-gen-es", opt: ["target=ts", "import_extension=js"] }],
      "src/proto",
      ["--exclude-path", "proto/node_process.proto"],
    );
  }
  if (language === "all" || language === "dart") {
    const version = run("dart", ["--version"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "inherit"],
    }).match(/^Dart SDK version: (\S+)/)?.[1];
    if (version !== dartToolchain.dart) {
      throw new Error(
        "Use pinned Dart " + dartToolchain.dart + " for generation",
      );
    }
    const config = join(root, "dart/.dart_tool/package_config.json");
    const { packages } = JSON.parse(readFileSync(config, "utf8"));
    const plugin = packages.find(({ name }) => name === "protoc_plugin");
    if (!plugin) throw new Error("Run dart pub get in packages/contracts/dart");
    const pluginRoot = new URL(plugin.rootUri, pathToFileURL(config));
    const executable = join(
      fileURLToPath(pluginRoot),
      "bin/protoc_plugin.dart",
    );
    generate(
      [{ local: ["dart", "--packages=" + config, executable] }],
      "dart/lib/src/proto",
      [
        "--exclude-path",
        "proto/graph_claim.proto",
        "--exclude-path",
        "proto/dataset_browser.proto",
        "--exclude-path",
        "proto/graph_retry.proto",
        "--exclude-path",
        "proto/compiled_graph.proto",
        "--exclude-path",
        "proto/frame_map.proto",
        "--exclude-path",
        "proto/captions.proto",
        "--exclude-path",
        "proto/hand_frames.proto",
        "--exclude-path",
        "proto/staff_operations.proto",
        "--exclude-path",
        "proto/hand_observations.proto",
        "--exclude-path",
        "proto/hand_presence.proto",
        "--exclude-path",
        "proto/node_process.proto",
        "--exclude-path",
        "proto/node_receipt.proto",
        "--exclude-path",
        "proto/segments.proto",
        "--exclude-path",
        "proto/result_manifest.proto",
        "--exclude-path",
        "proto/review_commands.proto",
        "--exclude-path",
        "proto/media_grant.proto",
      ],
    );
  }
  if (language === "all" || language === "python") {
    const protoc = ["uv", ...pythonTool, "python", "-m", "grpc_tools.protoc"];
    generate(
      ["python", "pyi"].map((protoc_builtin) => ({
        protoc_builtin,
        protoc_path: protoc,
      })),
      "python/src/stateaction_contracts",
      [
        "--path",
        "proto/graph_claim.proto",
        "--path",
        "proto/compiled_graph.proto",
        "--path",
        "proto/upload.proto",
        "--path",
        "proto/frame_map.proto",
        "--path",
        "proto/captions.proto",
        "--path",
        "proto/hand_observations.proto",
        "--path",
        "proto/hand_presence.proto",
        "--path",
        "proto/node_process.proto",
        "--path",
        "proto/node_receipt.proto",
        "--path",
        "proto/segments.proto",
        "--path",
        "proto/recording.proto",
        "--path",
        "proto/result_manifest.proto",
      ],
    );
  }
} finally {
  rmSync(output, { recursive: true, force: true });
}
