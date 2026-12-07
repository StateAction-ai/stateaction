-- SA-191: Keep exact historical JSON receipt bytes and commit to new binary
-- receipt bytes without rewriting accepted node results.

ALTER TABLE public.job_recipe_node_results
  ADD COLUMN receipt_proto_bytes bytea,
  DROP CONSTRAINT job_recipe_node_results_check2,
  ADD CONSTRAINT job_recipe_node_receipt_representation CHECK (
    (receipt IS NULL) = (receipt_sha256 IS NULL)
    AND num_nonnulls(receipt_bytes, receipt_proto_bytes) =
      CASE WHEN receipt IS NULL THEN 0 ELSE 1 END
    AND (receipt_proto_bytes IS NULL OR (
      octet_length(receipt_proto_bytes) BETWEEN 1 AND 524288
      AND octet_length(receipt::text) <= 1048576
    ))
    AND (
      receipt IS NULL OR receipt_sha256 = encode(sha256(
        coalesce(receipt_proto_bytes, convert_to(receipt_bytes, 'UTF8'))
      ), 'hex')
    )
  );

CREATE FUNCTION public.job_graph_settle_receipt(
  p_job uuid, p_node text, p_owner text, p_state text, p_error text,
  p_receipt text, p_receipt_proto bytea, p_document jsonb,
  p_outputs jsonb, p_fingerprint text
) RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  j public.jobs;
  n public.job_recipe_nodes;
  issued_claim public.job_recipe_node_claims;
  e public.job_recipe_node_evidence;
  r public.job_recipe_node_results;
  doc jsonb;
  digest text;
  receipt_files bigint;
  expired boolean;
BEGIN
  SELECT * INTO j FROM public.jobs WHERE id = p_job FOR UPDATE;
  SELECT * INTO n FROM public.job_recipe_nodes WHERE job_id = p_job AND node_id = p_node;
  IF n.job_id IS NULL OR p_owner IS NULL OR j.controller_lease_owner IS NULL
     OR j.controller_lease_expires_at IS NULL
     OR j.controller_lease_owner IS DISTINCT FROM p_owner
     OR j.controller_lease_expires_at <= clock_timestamp()
     OR NOT EXISTS (SELECT 1 FROM public.dispatch_admission WHERE job_id = p_job)
     OR jsonb_typeof(p_outputs) IS DISTINCT FROM 'array' OR jsonb_array_length(p_outputs) > 2000 THEN
    PERFORM public.catalog_raise('SAC04', 'node settlement requires the current job and lease');
  END IF;
  SELECT * INTO r FROM public.job_recipe_node_results WHERE job_id = p_job AND node_id = p_node;
  IF (p_receipt IS NOT NULL AND p_receipt_proto IS NOT NULL)
     OR (p_receipt_proto IS NULL) <> (p_document IS NULL) THEN
    PERFORM public.catalog_raise('SAC04', 'node receipt representations are inconsistent');
  END IF;
  IF p_receipt_proto IS NOT NULL THEN
    IF octet_length(p_receipt_proto) NOT BETWEEN 1 AND 524288
       OR jsonb_typeof(p_document) IS DISTINCT FROM 'object' THEN
      PERFORM public.catalog_raise('SAC04', 'node receipt exceeds the admitted cap or lacks a projection');
    END IF;
    doc := p_document;
    digest := encode(sha256(p_receipt_proto), 'hex');
  ELSIF p_receipt IS NOT NULL THEN
    IF octet_length(p_receipt) > 524288 THEN
      PERFORM public.catalog_raise('SAC04', 'node receipt exceeds the admitted cap');
    END IF;
    doc := p_receipt::jsonb;
    digest := encode(sha256(convert_to(p_receipt, 'UTF8')), 'hex');
  END IF;
  IF doc IS NOT NULL AND octet_length(doc::text) > 1048576 THEN
    PERFORM public.catalog_raise('SAC04', 'node receipt projection exceeds the admitted cap');
  END IF;
  expired := j.execution_deadline <= clock_timestamp();
  IF p_state = 'succeeded' AND r.state IS DISTINCT FROM 'succeeded' AND (j.state <> 'running' OR expired) THEN
    p_state := CASE WHEN j.state = 'cancel_requested' THEN 'cancelled' ELSE 'failed' END;
    p_error := CASE WHEN j.state = 'cancel_requested' THEN 'cancel_requested'
                    WHEN expired THEN 'execution_deadline' ELSE 'graph_worker_unclaimed' END;
    doc := NULL;
    digest := NULL;
    p_receipt := NULL;
    p_receipt_proto := NULL;
    p_document := NULL;
    p_outputs := '[]'::jsonb;
    p_fingerprint := NULL;
  END IF;
  IF r.job_id IS NOT NULL THEN
    IF (r.state,r.error_code,r.receipt_sha256,r.fingerprint_sha256,r.receipt)
       IS DISTINCT FROM (p_state,p_error,digest,p_fingerprint,doc) THEN
      PERFORM public.catalog_raise('SAC01', 'node settlement is immutable');
    END IF;
    RETURN;
  END IF;
  SELECT * INTO e FROM public.job_recipe_node_evidence WHERE job_id = p_job AND node_id = p_node;
  IF p_state = 'skipped' THEN
    IF doc IS NOT NULL OR jsonb_array_length(p_outputs) <> 0 THEN
      PERFORM public.catalog_raise('SAC04', 'a skipped node cannot have an execution or output');
    END IF;
    IF j.state = 'submit_unknown' AND EXISTS (
      SELECT 1 FROM public.job_recipe_node_claims outstanding
      LEFT JOIN public.job_recipe_node_results settled USING(job_id,node_id)
      WHERE outstanding.job_id = p_job AND outstanding.submission_started_at IS NOT NULL
        AND settled.job_id IS NULL
    ) THEN
      PERFORM public.catalog_raise('SAC04', 'an unresolved submission does not authorize skipping other nodes');
    END IF;
    SELECT * INTO issued_claim FROM public.job_recipe_node_claims WHERE job_id = p_job AND node_id = p_node;
    IF FOUND THEN
      IF issued_claim.submission_started_at IS NOT NULL OR e.job_id IS NOT NULL
        OR (j.state NOT IN ('cancel_requested','submit_unknown','needs_attention')
          AND j.execution_deadline > clock_timestamp()) THEN
        PERFORM public.catalog_raise('SAC04', 'a live or started claim cannot be skipped');
      END IF;
      INSERT INTO public.job_recipe_node_evidence (job_id,node_id,kind,observed)
      VALUES (p_job,p_node,'never_submitted',jsonb_build_object('reason',p_error));
    END IF;
  ELSIF e.job_id IS NULL OR e.execution_ref IS NULL THEN
    PERFORM public.catalog_raise('SAC04', 'node settlement requires terminal evidence for its exact call');
  END IF;
  IF p_state = 'succeeded' AND (
    doc IS NULL OR doc ->> 'jobId' IS DISTINCT FROM p_job::text
    OR doc ->> 'recipeRef' IS DISTINCT FROM (
      SELECT recipe_ref FROM public.job_recipe_graphs WHERE job_id = p_job
    )
    OR doc ->> 'recordingId' IS DISTINCT FROM j.recording_id::text
    OR doc ->> 'sourceManifestSha256' IS DISTINCT FROM j.source_manifest_sha256
    OR doc ->> 'recipeSha256' IS DISTINCT FROM (
      SELECT recipe_sha256 FROM public.job_recipe_graphs WHERE job_id = p_job
    )
    OR doc ->> 'nodeId' IS DISTINCT FROM p_node
    OR doc ->> 'module' IS DISTINCT FROM n.spec ->> 'module'
    OR doc ->> 'executionRef' IS DISTINCT FROM e.execution_ref
    OR NOT EXISTS (
      SELECT 1 FROM public.job_recipe_node_claims c WHERE c.job_id = p_job AND c.node_id = p_node
        AND c.claimed_at IS NOT NULL AND c.invocation_nonce = doc ->> 'claimRef'
    )
    OR NOT EXISTS (
      SELECT 1 FROM public.files f WHERE f.recording_id = j.recording_id
        AND f.role = 'source_mcap' AND f.purpose = 'source' AND f.state IN ('completed','verified')
        AND f.id::text = doc ->> 'sourceFileId' AND f.sha256 = doc ->> 'sourceSha256'
    )
    OR doc -> 'binding' IS DISTINCT FROM n.binding
    OR (j.execution_backend = 'modal' AND (
      NOT doc ? 'observedGpu'
      OR (n.spec #>> '{resources,gpu}' IS NULL) <> (doc ->> 'observedGpu' IS NULL)
    ))
    OR doc ->> 'status' IS DISTINCT FROM 'succeeded'
    OR p_fingerprint IS NULL
    OR j.state <> 'running'
  ) THEN
    PERFORM public.catalog_raise('SAC04', 'successful receipt must prove this admitted execution');
  END IF;
  IF p_state = 'succeeded' THEN
    SELECT sum((SELECT count(*) FROM jsonb_each(value -> 'files'))) INTO receipt_files
      FROM jsonb_each(doc -> 'outputs');
    IF receipt_files IS NULL OR receipt_files <> jsonb_array_length(p_outputs) OR receipt_files < 1
       OR ARRAY(SELECT key FROM jsonb_each(doc -> 'outputs') ORDER BY key)
          IS DISTINCT FROM ARRAY(SELECT key FROM jsonb_each(n.spec -> 'outputs') ORDER BY key)
       OR EXISTS (
         SELECT 1 FROM jsonb_array_elements(p_outputs) AS x(value)
         WHERE NOT EXISTS (
           SELECT 1 FROM public.files f
           JOIN public.job_output_slots s ON s.job_id = f.job_id AND s.file_id = f.id
           JOIN public.job_graph_file_verifications v ON v.file_id = f.id AND v.job_id = p_job
             AND v.node_id = p_node AND v.sha256 = f.sha256 AND v.size_bytes = f.size_bytes
           WHERE f.job_id = p_job AND f.recording_id = j.recording_id
             AND f.id::text = x.value ->> 'fileId' AND f.purpose = 'output'
             AND f.state IN ('completed','verified') AND f.size_bytes = f.observed_size_bytes
             AND f.size_bytes::text = x.value ->> 'sizeBytes' AND f.sha256 = x.value ->> 'sha256'
             AND s.slot = 'nodes/' || p_node || '/' || (x.value ->> 'name')
             AND public.graph_output_allowed(p_job,p_node,x.value ->> 'name',f.role)
             AND n.spec #>> ARRAY['outputs',x.value ->> 'port'] = x.value ->> 'artifactType'
             AND doc #>> ARRAY['outputs',x.value ->> 'port','kind'] = x.value ->> 'artifactType'
             AND doc #>> ARRAY['outputs',x.value ->> 'port','files',x.value ->> 'logicalFile','name'] = x.value ->> 'name'
             AND doc #>> ARRAY['outputs',x.value ->> 'port','files',x.value ->> 'logicalFile','sha256'] = f.sha256
             AND doc #>> ARRAY['outputs',x.value ->> 'port','files',x.value ->> 'logicalFile','sizeBytes'] = f.size_bytes::text
         )
       ) THEN
      PERFORM public.catalog_raise('SAC04', 'result outputs must match the complete verified node inventory');
    END IF;
  ELSIF jsonb_array_length(p_outputs) <> 0 OR doc IS NOT NULL OR p_fingerprint IS NOT NULL THEN
    PERFORM public.catalog_raise('SAC04', 'failed node settlement does not attach unverified output');
  END IF;
  INSERT INTO public.job_recipe_node_results
    (job_id,node_id,state,error_code,receipt,receipt_bytes,receipt_proto_bytes,receipt_sha256,fingerprint_sha256)
  VALUES (p_job,p_node,p_state,p_error,doc,p_receipt,p_receipt_proto,digest,p_fingerprint);
  INSERT INTO public.job_recipe_node_outputs
    (job_id,node_id,port,artifact_type,file_id,sha256,size_bytes)
  SELECT p_job,p_node,value ->> 'port',value ->> 'artifactType',
    (value ->> 'fileId')::uuid,value ->> 'sha256',(value ->> 'sizeBytes')::bigint
  FROM jsonb_array_elements(p_outputs);
END $$;
REVOKE ALL ON FUNCTION public.job_graph_settle_receipt(uuid,text,text,text,text,text,bytea,jsonb,jsonb,text) FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.job_graph_record_result(
  p_job uuid, p_node text, p_owner text, p_state text, p_error text,
  p_receipt text, p_outputs jsonb, p_fingerprint text
) RETURNS void LANGUAGE sql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT public.job_graph_settle_receipt(
    p_job,p_node,p_owner,p_state,p_error,p_receipt,NULL::bytea,NULL::jsonb,p_outputs,p_fingerprint
  )
$$;

-- The application codec derives p_document from p_receipt. The binary wrapper
-- is granted only to the existing app role, and the definer still checks the
-- admitted identity, lease, terminal call proof and complete output inventory.
CREATE FUNCTION public.job_graph_record_result_proto(
  p_job uuid, p_node text, p_owner text, p_state text, p_error text,
  p_receipt bytea, p_document jsonb, p_outputs jsonb, p_fingerprint text
) RETURNS void LANGUAGE sql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT public.job_graph_settle_receipt(
    p_job,p_node,p_owner,p_state,p_error,NULL::text,p_receipt,p_document,p_outputs,p_fingerprint
  )
$$;
REVOKE ALL ON FUNCTION public.job_graph_record_result_proto(uuid,text,text,text,text,bytea,jsonb,jsonb,text) FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.stateaction_grant_recipe_graph_app(p_role name) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  EXECUTE format('REVOKE ALL ON public.job_recipe_graphs, public.job_recipe_nodes, public.job_recipe_node_claims, public.job_recipe_node_evidence, public.job_recipe_node_results, public.job_recipe_node_outputs, public.job_graph_seals FROM %I', p_role);
  EXECUTE format('GRANT SELECT ON public.job_recipe_graphs, public.job_recipe_nodes, public.job_recipe_node_claims, public.job_recipe_node_evidence, public.job_recipe_node_results, public.job_recipe_node_outputs, public.job_graph_seals TO %I', p_role);
  EXECUTE format('REVOKE ALL ON public.job_graph_file_verifications FROM %I', p_role);
  EXECUTE format('GRANT SELECT ON public.job_graph_file_verifications TO %I', p_role);
  EXECUTE format('GRANT EXECUTE ON FUNCTION public.job_graph_verify_file(uuid,text,text,uuid,text,text,bigint) TO %I', p_role);
  EXECUTE format('GRANT EXECUTE ON FUNCTION public.job_graph_begin_submission(uuid,text,text), public.job_graph_bind_call(uuid,text,text,text), public.job_graph_record_terminal(uuid,text,text,text,text,jsonb) TO %I', p_role);
  EXECUTE format('GRANT EXECUTE ON FUNCTION public.job_graph_seal(uuid,text,text) TO %I', p_role);
  EXECUTE format('GRANT EXECUTE ON FUNCTION public.job_graph_reserve_copies(uuid,text), public.job_graph_finish_copies(uuid,text) TO %I', p_role);
  EXECUTE format('GRANT EXECUTE ON FUNCTION public.job_graph_take_claim(uuid,text,text,text,text,text,text) TO %I', p_role);
  EXECUTE format('GRANT EXECUTE ON FUNCTION public.job_graph_record_result(uuid,text,text,text,text,text,jsonb,text) TO %I', p_role);
  EXECUTE format('GRANT EXECUTE ON FUNCTION public.job_graph_record_result_proto(uuid,text,text,text,text,bytea,jsonb,jsonb,text) TO %I', p_role);
  EXECUTE format('GRANT EXECUTE ON FUNCTION public.job_graph_issue_claim(uuid,text,text,jsonb,text,integer) TO %I', p_role);
  EXECUTE format('GRANT EXECUTE ON FUNCTION public.job_pin_recipe_graph(uuid,jsonb,jsonb) TO %I', p_role);
END $$;
REVOKE ALL ON FUNCTION public.stateaction_grant_recipe_graph_app(name) FROM PUBLIC;
