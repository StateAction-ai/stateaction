-- SA-185: Allow releasing dispatch_admission for an already-terminal (failed/cancelled)
-- graph job whose controller lease expired before graph_nodes_terminal was recorded.
-- Exact per-node call proof (c.execution_ref = p_execution_ref), job_graph_settled(),
-- append-only evidence, and finished-job immutability remain strictly enforced.

CREATE OR REPLACE FUNCTION public.job_graph_record_terminal(
  p_job uuid, p_node text, p_owner text, p_kind text, p_execution_ref text, p_observed jsonb
) RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  j public.jobs;
  c public.job_recipe_node_claims;
  e public.job_recipe_node_evidence;
BEGIN
  SELECT * INTO j FROM public.jobs WHERE id = p_job FOR UPDATE;
  SELECT * INTO c FROM public.job_recipe_node_claims WHERE job_id = p_job AND node_id = p_node;
  IF c.execution_ref IS NULL OR c.execution_ref IS DISTINCT FROM p_execution_ref
     OR (j.state NOT IN ('failed', 'cancelled')
         AND (j.controller_lease_owner IS DISTINCT FROM p_owner
              OR j.controller_lease_expires_at <= clock_timestamp()))
     OR NOT EXISTS (SELECT 1 FROM public.dispatch_admission WHERE job_id = p_job)
     OR p_kind IS DISTINCT FROM (CASE j.execution_backend WHEN 'modal'
        THEN 'provider_call_terminal' WHEN 'local' THEN 'local_child_reaped' END) THEN
    PERFORM public.catalog_raise('SAC04', 'terminal evidence requires the current lease and exact call');
  END IF;
  SELECT * INTO e FROM public.job_recipe_node_evidence WHERE job_id = p_job AND node_id = p_node;
  IF FOUND THEN
    IF (e.kind, e.execution_ref, e.observed) IS DISTINCT FROM (p_kind, p_execution_ref, p_observed) THEN
      PERFORM public.catalog_raise('SAC01', 'node execution evidence is immutable');
    END IF;
    RETURN;
  END IF;
  INSERT INTO public.job_recipe_node_evidence (job_id, node_id, kind, execution_ref, observed)
  VALUES (p_job, p_node, p_kind, p_execution_ref, p_observed);
END $$;

CREATE OR REPLACE FUNCTION public.job_execution_evidence_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  j public.jobs;
  latest_call text;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    PERFORM public.catalog_raise('SAC01', 'execution evidence is append-only');
  END IF;
  SELECT * INTO j FROM public.jobs WHERE id = NEW.job_id FOR UPDATE;
  IF NOT EXISTS (SELECT 1 FROM public.dispatch_admission WHERE slot = 1 AND job_id = NEW.job_id) THEN
    PERFORM public.catalog_raise('SAC04', 'evidence applies only to the job holding the admission slot');
  END IF;
  IF EXISTS (SELECT 1 FROM public.job_recipe_graphs WHERE job_id = NEW.job_id)
     AND NEW.kind <> 'pre_submission_rejected' THEN
    IF NEW.kind <> 'graph_nodes_terminal' OR NOT public.job_graph_settled(NEW.job_id)
       OR (j.state NOT IN ('failed', 'cancelled')
           AND (j.controller_lease_owner IS DISTINCT FROM NEW.recorded_by
                OR j.controller_lease_expires_at <= clock_timestamp())) THEN
      PERFORM public.catalog_raise('SAC04', 'graph evidence requires exact node proofs and the current lease');
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.kind = 'graph_nodes_terminal' THEN
    PERFORM public.catalog_raise('SAC04', 'job has no admitted graph');
  END IF;
  IF NEW.kind = 'pre_submission_rejected' THEN
    IF j.submission_intent_at IS NOT NULL OR j.execution_call_id IS NOT NULL
       OR j.invocation_nonce IS NOT NULL
       OR EXISTS (SELECT 1 FROM public.job_recipe_node_claims c WHERE c.job_id = NEW.job_id)
       OR EXISTS (SELECT 1 FROM public.job_stage_claims c WHERE c.job_id = NEW.job_id) THEN
      PERFORM public.catalog_raise('SAC04', 'a submitted job cannot be released as never submitted');
    END IF;
  ELSE
    IF j.recipe IS NULL THEN
      IF j.execution_call_id IS DISTINCT FROM NEW.execution_ref THEN
        PERFORM public.catalog_raise('SAC04', 'evidence must name the exact recorded execution');
      END IF;
    ELSE
      SELECT coalesce(c.call_id, r.call_id) INTO latest_call
      FROM public.job_stage_claims c
      LEFT JOIN public.job_stage_runs r ON r.job_id = c.job_id AND r.stage = c.stage
      WHERE c.job_id = NEW.job_id
      ORDER BY public.job_stage_ord(c.stage) DESC LIMIT 1;
      IF latest_call IS NULL OR latest_call IS DISTINCT FROM NEW.execution_ref THEN
        PERFORM public.catalog_raise('SAC04', 'evidence must name the call of the latest issued stage');
      END IF;
      IF EXISTS (SELECT 1 FROM public.job_stage_claims c
                 WHERE c.job_id = NEW.job_id
                   AND NOT EXISTS (SELECT 1 FROM public.job_stage_evidence e
                                   WHERE e.job_id = c.job_id AND e.stage = c.stage
                                     AND e.execution_ref = public.job_stage_call(c.job_id, c.stage))) THEN
        PERFORM public.catalog_raise('SAC04', 'every issued stage needs terminal evidence for its call');
      END IF;
    END IF;
    IF (NEW.kind = 'local_child_reaped') IS DISTINCT FROM (j.execution_backend = 'local') THEN
      PERFORM public.catalog_raise('SAC04', 'evidence kind does not match the job execution backend');
    END IF;
  END IF;
  RETURN NEW;
END $$;
