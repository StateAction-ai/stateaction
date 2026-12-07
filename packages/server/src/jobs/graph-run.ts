import { executeSql } from "../database.js";
import { randomBytes } from "node:crypto";
import {
  decodeNodeReceipt,
  type DecodedNodeReceipt,
  requestSha256,
  type CompiledGraph,
} from "@stateaction/contracts";
import {
  ObjectHashError,
  objectVerificationMs,
} from "../acceptance/storage.js";
import { hashServiceToken } from "../auth/service.js";
import { inTransaction } from "../catalog/catalog.js";
import { CatalogError } from "../catalog/errors.js";
import { TransportError } from "../transport/errors.js";
import type { JobsDeps } from "./service.js";
import {
  proveStoredNodeReceipt,
  storedNodeReceiptColumns,
  type StoredNodeReceipt,
} from "./stored-node-receipt.js";

type GraphAction = { owner: string; nodeId: string } & (
  | { action: "issue_node_claim"; bindingSha256: string }
  | { action: "begin_node_submission" }
  | {
      action: "record_node_result";
      state: "succeeded" | "failed" | "cancelled" | "skipped";
      errorCode: string | null;
      receipt: string | Uint8Array | null;
      files: {
        port: string;
        logicalFile: string;
        name: string;
        fileId: string;
      }[];
    }
  | { action: "record_node_call"; executionRef: string }
  | {
      action: "record_node_terminal";
      executionRef: string;
      kind: "local_child_reaped" | "provider_call_terminal";
      observed: Record<string, unknown>;
    }
);

export async function readGraphRun(
  deps: Pick<JobsDeps, "pool">,
  jobId: string,
) {
  const { rows } = await executeSql(
    deps.pool,
    `WITH selected_run AS (
       SELECT g.job_id, g.parent_job_id, g.graph, i.task_input
       FROM job_recipe_graphs g
       JOIN job_inputs i USING (job_id)
       WHERE g.job_id = ($1::text)::uuid
     ),
     node_documents AS (
       SELECT n.job_id, n.node_id,
         jsonb_build_object(
           'state', coalesce(r.state, CASE
             WHEN c.submission_started_at IS NOT NULL THEN 'outstanding'
             WHEN c.job_id IS NOT NULL THEN 'issued'
             ELSE 'pending'
           END),
           'executionRef', c.execution_ref,
           'binding', n.binding,
           'budgetSeconds', n.budget_seconds,
           'startDeadline', to_char(c.start_deadline AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
           'startedAt', to_char(c.submission_started_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
           'claimedAt', to_char(c.claimed_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
           'verifiedOutputs', coalesce(outputs.inventory, '[]'::jsonb)
         ) AS document
       FROM selected_run run
       JOIN job_recipe_nodes n ON n.job_id IN (run.job_id, run.parent_job_id)
       LEFT JOIN job_recipe_node_claims c ON c.job_id = n.job_id AND c.node_id = n.node_id
       LEFT JOIN job_recipe_node_results r ON r.job_id = n.job_id AND r.node_id = n.node_id
       CROSS JOIN LATERAL (
         SELECT jsonb_agg(jsonb_build_object(
           'port', o.port, 'artifactType', o.artifact_type, 'fileId', o.file_id,
           'sha256', o.sha256, 'sizeBytes', o.size_bytes::text
         ) ORDER BY o.port, o.file_id) AS inventory
         FROM job_recipe_node_outputs o
         WHERE o.job_id = n.job_id AND o.node_id = n.node_id
       ) outputs
     ),
     run_nodes AS (
       SELECT job_id, jsonb_object_agg(node_id, document) AS nodes
       FROM node_documents
       GROUP BY job_id
     )
     SELECT run.graph, run.task_input AS task, current_nodes.nodes,
            coalesce(parent_nodes.nodes, '{}'::jsonb) AS "parentNodes"
     FROM selected_run run
     LEFT JOIN run_nodes current_nodes ON current_nodes.job_id::text = $1::text
     LEFT JOIN run_nodes parent_nodes ON parent_nodes.job_id = run.parent_job_id`,
    [jobId],
  );
  if (!rows[0]) throw new TransportError("not_found", "Job graph not found");
  return rows[0];
}

export async function applyGraphAction(
  deps: JobsDeps,
  jobId: string,
  input: GraphAction,
) {
  const { owner, nodeId } = input;
  try {
    if (input.action === "record_node_result")
      return await recordNodeResult(deps, jobId, input);
    return await inTransaction(deps.pool, async (tx) => {
      if (input.action === "issue_node_claim") {
        const {
          rows: [node],
        } = await executeSql<{ binding: Record<string, unknown> }>(
          tx,
          "SELECT binding FROM job_recipe_nodes WHERE job_id = $1 AND node_id = $2",
          [jobId, nodeId],
        );
        if (!node || requestSha256(node.binding) !== input.bindingSha256)
          throw new TransportError("conflict", "Node binding changed");
        const token = "sa_svc_" + randomBytes(32).toString("base64url");
        const {
          rows: [grant],
        } = await executeSql<{
          issued: boolean;
          start_deadline: Date;
          execution_deadline: Date;
        }>(tx, "SELECT * FROM job_graph_issue_claim($1,$2,$3,$4,$5,$6)", [
          jobId,
          nodeId,
          owner,
          node.binding,
          hashServiceToken(token),
          deps.config.startDeadlineSeconds,
        ]);
        if (!grant?.issued) return { state: "already_issued" };
        return {
          state: "issued",
          bootstrapToken: token,
          startDeadline: grant.start_deadline.toISOString(),
          executionDeadline: grant.execution_deadline.toISOString(),
        };
      }
      if (input.action === "begin_node_submission") {
        const { rows } = await executeSql<{ state: string }>(
          tx,
          "SELECT job_graph_begin_submission($1,$2,$3) AS state",
          [jobId, nodeId, owner],
        );
        return rows[0];
      }
      if (input.action === "record_node_call") {
        await executeSql(tx, "SELECT job_graph_bind_call($1,$2,$3,$4)", [
          jobId,
          nodeId,
          owner,
          input.executionRef,
        ]);
      } else {
        await executeSql(
          tx,
          "SELECT job_graph_record_terminal($1,$2,$3,$4,$5,$6)",
          [
            jobId,
            nodeId,
            owner,
            input.kind,
            input.executionRef,
            input.observed,
          ],
        );
      }
      return { state: "recorded" };
    });
  } catch (error) {
    if (error instanceof CatalogError) {
      throw new TransportError(
        error.code === "idempotency_conflict" ? "conflict" : error.code,
        error.message,
        { cause: error },
      );
    }
    throw error;
  }
}

type NodeClaim = {
  nodeId: string;
  invocationNonce: string;
  executionRef: string;
  backend: "local" | "modal";
  bindingSha256: string;
};
type NodeInputFile = {
  id: string;
  sha256: string;
  size_bytes: string;
  object_key: string;
};

export async function claimGraphNode(
  deps: JobsDeps,
  jobId: string,
  input: NodeClaim,
  bootstrapToken: string,
) {
  const uploadToken = "sa_svc_" + randomBytes(32).toString("base64url");
  try {
    return await inTransaction(deps.pool, async (tx) => {
      const {
        rows: [pinned],
      } = await executeSql<{
        graph: CompiledGraph;
        task: Record<string, unknown>;
        binding: Record<string, unknown>;
        inputs: Record<string, { from: string; type: string }>;
        execution_deadline: Date;
        parent_job_id: string | null;
      }>(
        tx,
        `SELECT g.graph, i.task_input AS task, n.binding, n.spec -> 'inputs' AS inputs,
             j.execution_deadline, g.parent_job_id
         FROM job_recipe_graphs g JOIN jobs j ON j.id = g.job_id
         JOIN job_inputs i ON i.job_id = g.job_id
         JOIN job_recipe_nodes n ON n.job_id = g.job_id
         WHERE g.job_id = $1 AND n.node_id = $2`,
        [jobId, input.nodeId],
      );
      if (!pinned || requestSha256(pinned.binding) !== input.bindingSha256)
        throw new TransportError("not_found", "Node bootstrap is unavailable");
      await executeSql(
        tx,
        "SELECT job_graph_take_claim($1,$2,$3,$4,$5,$6,$7)",
        [
          jobId,
          input.nodeId,
          hashServiceToken(bootstrapToken),
          input.invocationNonce,
          input.backend,
          input.executionRef,
          hashServiceToken(uploadToken),
        ],
      );
      const seconds = Math.min(
        deps.config.readUrlSeconds,
        Math.floor((pinned.execution_deadline.getTime() - Date.now()) / 1000),
      );
      if (seconds <= 0)
        throw new TransportError("forbidden", "Node deadline passed");
      const signed = async (file: NodeInputFile) => ({
        fileId: file.id,
        sha256: file.sha256,
        sizeBytes: file.size_bytes,
        readUrl: await deps.presignRead(file.object_key, seconds),
      });
      const {
        rows: [source],
      } = await executeSql<NodeInputFile>(
        tx,
        `SELECT f.id, f.sha256, f.size_bytes::text, f.object_key
         FROM jobs j JOIN recording_admissions a ON a.recording_id = j.recording_id
           AND a.source_manifest_sha256 = j.source_manifest_sha256 AND a.outcome = 'admitted'
         JOIN files f ON f.recording_id = j.recording_id
           AND f.purpose = 'source' AND f.role = 'source_mcap'
           AND f.state IN ('verified', 'completed')
           AND a.declared_files @> jsonb_build_array(jsonb_build_object(
             'fileId', f.id::text, 'role', 'source_mcap', 'sha256', f.sha256, 'required', true
           ))
         WHERE j.id = $1`,
        [jobId],
      );
      if (!source)
        throw new TransportError(
          "conflict",
          "Sealed MCAP input is unavailable",
        );
      async function producerFiles(
        producerJobId: string,
        producerId: string,
        port: string,
      ) {
        const missing = () =>
          new TransportError(
            "conflict",
            "Verified producer file is unavailable",
          );
        const {
          rows: [stored],
        } = await executeSql<StoredNodeReceipt>(
          tx,
          `SELECT ${storedNodeReceiptColumns}
           FROM job_recipe_node_results r
           LEFT JOIN job_recipe_node_results original
             ON original.job_id = r.reuse_job_id AND original.node_id = r.node_id
           WHERE r.job_id = $1 AND r.node_id = $2 AND r.state = 'succeeded'`,
          [producerJobId, producerId],
        );
        const receipt = stored && proveStoredNodeReceipt(stored);
        const files =
          receipt && Object.hasOwn(receipt.outputs, port)
            ? receipt.outputs[port]?.files
            : undefined;
        if (!files) throw missing();
        const { rows } = await executeSql<NodeInputFile & { name: string }>(
          tx,
          `SELECT f.id, o.sha256, o.size_bytes::text, f.object_key,
                  split_part(s.slot,'/',3) AS name
           FROM job_recipe_node_outputs o JOIN files f ON f.id = o.file_id AND f.job_id = o.job_id
           JOIN job_output_slots s ON s.job_id = o.job_id AND s.file_id = f.id
           WHERE o.job_id = $1 AND o.node_id = $2 AND o.port = $3`,
          [producerJobId, producerId, port],
        );
        const storedByName = new Map(rows.map((row) => [row.name, row]));
        const descriptors = Object.entries(files).map(
          ([logicalFile, expected]) => {
            const file = storedByName.get(expected.name);
            if (
              !file ||
              file.sha256 !== expected.sha256 ||
              file.size_bytes !== String(expected.sizeBytes)
            )
              throw missing();
            return { logicalFile, file };
          },
        );
        if (!descriptors.length || descriptors.length !== rows.length)
          throw missing();
        return Object.fromEntries(
          await Promise.all(
            descriptors.map(async ({ logicalFile, file }) => [
              logicalFile,
              await signed(file),
            ]),
          ),
        );
      }
      const inputs: Record<
        string,
        Awaited<ReturnType<typeof producerFiles>>
      > = {};
      for (const [port, edge] of Object.entries(pinned.inputs)) {
        if (edge.from === "recording.source" || edge.from === "clip.video")
          continue;
        const [producerId, producerPort] = edge.from.split(".");
        const producerJobId =
          pinned.parent_job_id &&
          pinned.graph.nodes[producerId!]?.scope === "recording"
            ? pinned.parent_job_id
            : jobId;
        inputs[port] = await producerFiles(
          producerJobId,
          producerId!,
          producerPort!,
        );
      }
      let clipPlan = null;
      if (pinned.parent_job_id) {
        const fanOut = pinned.graph.fanOut?.clip.split(".");
        if (!fanOut)
          throw new TransportError("conflict", "Verified plan is unavailable");
        const plan = await producerFiles(
          pinned.parent_job_id,
          fanOut[0]!,
          fanOut[1]!,
        );
        if (!plan.plan)
          throw new TransportError("conflict", "Verified plan is unavailable");
        clipPlan = plan.plan;
      }
      return {
        task: pinned.task,
        graph: pinned.graph,
        binding: pinned.binding,
        source: await signed(source),
        clipPlan,
        producerFiles: inputs,
        deadline: pinned.execution_deadline.toISOString(),
        uploadToken,
      };
    });
  } catch (error) {
    if (error instanceof CatalogError) {
      throw new TransportError(
        error.code === "idempotency_conflict" ? "conflict" : error.code,
        error.message,
        { cause: error },
      );
    }
    throw error;
  }
}

type NodeResult = Extract<GraphAction, { action: "record_node_result" }>;
type NodeOutput = NodeResult["files"][number] & {
  artifactType: string;
  sizeBytes: string;
  sha256: string;
};

async function recordNodeResult(
  deps: JobsDeps,
  jobId: string,
  input: NodeResult,
) {
  const { nodeId, owner } = input;
  if (input.state !== "succeeded") {
    if (input.receipt !== null || input.files.length)
      throw new TransportError(
        "conflict",
        "Unproved output cannot settle a node",
      );
    return settleNode(deps, jobId, input);
  }
  if (!deps.acceptance || !input.receipt)
    throw new TransportError(
      "conflict",
      "Node receipt verification is unavailable",
    );
  const raw =
    typeof input.receipt === "string"
      ? Buffer.from(input.receipt, "utf8")
      : input.receipt;
  let proofOfReceipt: DecodedNodeReceipt;
  try {
    proofOfReceipt = decodeNodeReceipt(
      raw,
      typeof input.receipt === "string" ? "json" : undefined,
    );
  } catch {
    throw new TransportError("invalid_request", "Invalid node receipt");
  }
  const { receipt } = proofOfReceipt;
  const exactReceipt = { raw, ...proofOfReceipt };
  const {
    rows: [facts],
  } = await executeSql<{
    spec: { producers: string[] };
    binding: Record<string, unknown>;
    parent_job_id: string | null;
    clip: unknown;
    state: string;
    execution_deadline: Date;
    expired: boolean;
    settled_fingerprint: string | null;
  }>(
    deps.pool,
    `SELECT n.spec, n.binding, g.parent_job_id, i.task_input -> 'clip' as clip,
            j.execution_deadline, j.state, j.execution_deadline <= clock_timestamp() AS expired,
            r.fingerprint_sha256 AS settled_fingerprint
     FROM job_recipe_nodes n JOIN jobs j ON j.id = n.job_id
     JOIN job_recipe_graphs g ON g.job_id = j.id JOIN job_inputs i ON i.job_id = j.id
     JOIN job_recipe_node_evidence e ON e.job_id = n.job_id AND e.node_id = n.node_id
     LEFT JOIN job_recipe_node_results r ON r.job_id = n.job_id AND r.node_id = n.node_id AND r.state = 'succeeded'
     WHERE n.job_id = $1 AND n.node_id = $2 AND j.controller_lease_owner = $3
       AND j.controller_lease_expires_at > clock_timestamp() AND e.execution_ref = $4`,
    [jobId, nodeId, owner, receipt.executionRef],
  );
  if (!facts)
    throw new TransportError("conflict", "Node terminal proof is unavailable");
  if (
    !facts.settled_fingerprint &&
    (facts.state !== "running" || facts.expired)
  )
    return settleNode(deps, jobId, input, [], null, exactReceipt);
  if (
    input.files.length !==
      Object.values(receipt.outputs).reduce(
        (n, p) => n + Object.keys(p.files).length,
        0,
      ) ||
    new Set(input.files.map((file) => file.fileId)).size !== input.files.length
  )
    throw new TransportError("conflict", "Node output inventory is incomplete");

  const { rows } = await executeSql<
    NodeInputFile & { slot: string; verified: boolean }
  >(
    deps.pool,
    `SELECT f.id, f.object_key, f.size_bytes::text, f.sha256, s.slot,
            (v.file_id IS NOT NULL) AS verified
     FROM files f JOIN job_output_slots s ON s.job_id = f.job_id AND s.file_id = f.id
     LEFT JOIN job_graph_file_verifications v ON v.file_id = f.id AND v.job_id = f.job_id
       AND v.node_id = $3 AND v.sha256 = f.sha256 AND v.size_bytes = f.size_bytes
     WHERE f.job_id = $1 AND f.id = ANY($2::uuid[])
       AND f.purpose = 'output' AND f.state IN ('completed','verified')
       AND (NOT $4::boolean OR EXISTS (
         SELECT 1 FROM job_recipe_node_outputs o WHERE o.job_id = f.job_id
           AND o.node_id = $3 AND o.file_id = f.id
       ))`,
    [
      jobId,
      input.files.map((file) => file.fileId),
      nodeId,
      !!facts.settled_fingerprint,
    ],
  );
  const storedFiles = new Map(rows.map((file) => [file.id, file]));
  const files = input.files.map((file) => {
    const port = receipt.outputs[file.port];
    const expected = port?.files[file.logicalFile];
    const stored = storedFiles.get(file.fileId);
    if (
      !port ||
      !expected ||
      expected.name !== file.name ||
      !stored ||
      stored.slot !== `nodes/${nodeId}/${file.name}` ||
      Number(stored.size_bytes) !== expected.sizeBytes ||
      stored.sha256 !== expected.sha256
    )
      throw new TransportError(
        "conflict",
        "Node output does not match its receipt and stored slot",
      );
    return { file, stored, artifactType: port.kind, size: expected.sizeBytes };
  });

  if (facts.settled_fingerprint)
    return settleNode(
      deps,
      jobId,
      input,
      [],
      facts.settled_fingerprint,
      exactReceipt,
    );
  const sliceEnd = Date.now() + deps.acceptance.config.verifySliceMs;
  for (const { file, stored, size } of files) {
    if (stored.verified) continue;
    if (Date.now() >= Math.min(sliceEnd, facts.execution_deadline.getTime()))
      return { state: "verifying" };
    let actual;
    try {
      actual = await deps.acceptance.hasher.hash(
        stored.object_key,
        size,
        objectVerificationMs(size, facts.execution_deadline),
      );
    } catch (error) {
      if (
        !(error instanceof ObjectHashError) ||
        error.code === "object_read_failed"
      )
        return { state: "verifying" };
      return settleNode(deps, jobId, {
        ...input,
        state: "failed",
        errorCode:
          error.code === "object_missing"
            ? "node_output_missing"
            : "node_output_hash_mismatch",
        receipt: null,
      });
    }
    if (actual.bytes !== size || actual.sha256 !== stored.sha256)
      return settleNode(deps, jobId, {
        ...input,
        state: "failed",
        errorCode: "node_output_hash_mismatch",
        receipt: null,
      });
    const {
      rows: [proof],
    } = await inTransaction(deps.pool, (tx) =>
      executeSql<{ recorded: boolean }>(
        tx,
        "SELECT job_graph_verify_file($1,$2,$3,$4,$5,$6,$7) AS recorded",
        [jobId, nodeId, owner, file.fileId, file.name, actual.sha256, size],
      ),
    );
    if (!proof?.recorded)
      return settleNode(deps, jobId, input, [], null, exactReceipt);
  }
  if (Date.now() >= sliceEnd) return { state: "verifying" };

  const inputs = await executeSql(
    deps.pool,
    `SELECT o.node_id, o.port, o.sha256, o.artifact_type
     FROM job_recipe_node_outputs o
     WHERE o.job_id IN ($1,$2::uuid) AND o.node_id IN (
      SELECT jsonb_array_elements_text($3::jsonb)
     )
     ORDER BY o.node_id,o.port,o.artifact_type,o.sha256`,
    [jobId, facts.parent_job_id, JSON.stringify(facts.spec.producers)],
  );
  return settleNode(
    deps,
    jobId,
    input,
    files.map(({ file, stored, artifactType }) => ({
      ...file,
      artifactType,
      sizeBytes: stored.size_bytes,
      sha256: stored.sha256,
    })),
    requestSha256({
      spec: facts.spec,
      binding: facts.binding,
      input: inputs.rows,
      sourceSha256: receipt.sourceSha256,
      clip: facts.clip,
    }),
    exactReceipt,
  );
}

async function settleNode(
  deps: JobsDeps,
  jobId: string,
  input: NodeResult,
  verified: NodeOutput[] = [],
  fingerprint: string | null = null,
  exactReceipt?: DecodedNodeReceipt & { raw: Uint8Array },
) {
  const { state, errorCode } = input;
  const common = [jobId, input.nodeId, input.owner, state, errorCode];
  const outputs = JSON.stringify(state === "succeeded" ? verified : []);
  await inTransaction(deps.pool, async (tx) => {
    if (state === "succeeded" && exactReceipt?.encoding === "protobuf") {
      await executeSql(
        tx,
        "SELECT job_graph_record_result_proto($1,$2,$3,$4,$5,$6,$7,$8,$9)",
        [
          ...common,
          Buffer.from(exactReceipt.raw),
          JSON.stringify(exactReceipt.receipt),
          outputs,
          fingerprint,
        ],
      );
      return;
    }
    await executeSql(
      tx,
      "SELECT job_graph_record_result($1,$2,$3,$4,$5,$6,$7,$8)",
      [
        ...common,
        state === "succeeded" && exactReceipt
          ? Buffer.from(exactReceipt.raw).toString("utf8")
          : null,
        outputs,
        state === "succeeded" ? fingerprint : null,
      ],
    );
  });
  return { state: "recorded" };
}
