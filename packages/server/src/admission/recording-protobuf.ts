import {
  create,
  fromBinary,
  toBinary,
  type DescMessage,
} from "@bufbuild/protobuf";
import {
  RecordingCreateSchema,
  RecordingSealSchema,
  RecordingSuccessSchema,
  validateValue,
} from "@stateaction/contracts";
import { CatalogError } from "../catalog/errors.js";
import { toRecordingV2, type RecordingView } from "./recordings.js";

function decode<Schema extends DescMessage>(schema: Schema, bytes: Uint8Array) {
  try {
    return fromBinary(schema, bytes, { readUnknownFields: false });
  } catch {
    throw new CatalogError("invalid_request", "Malformed protobuf request");
  }
}

function validatedProjection(contract: string, value: unknown): unknown {
  const result = validateValue(contract, value);
  if (!result.valid)
    throw new CatalogError("invalid_request", "Request failed " + result.code);
  return result.value;
}

export function decodeRecordingCreate(bytes: Uint8Array): unknown {
  const {
    clientRecordingId,
    captureFormat,
    rgbProfile,
    startedAt,
    device,
    simulation,
  } = decode(RecordingCreateSchema, bytes);
  type Source = NonNullable<
    NonNullable<typeof simulation>["provenance"]
  >["camera"];
  const source = (value: NonNullable<Source>) => ({
    status: value.status,
    ...(value.label !== undefined && { label: value.label }),
  });

  // These schema fields restore the JSON v2 digest input for existing registrations.
  return validatedProjection("http.recording-create.v2", {
    schema: "stateaction.recording_create.v2",
    clientRecordingId,
    captureFormat,
    rgbProfile,
    startedAt,
    ...(device && {
      device: {
        model: device.model,
        osVersion: device.osVersion,
        appVersion: device.appVersion,
      },
    }),
    ...(simulation && {
      simulation: {
        schema: "stateaction.simulation_provenance.v1",
        qualification: simulation.qualification,
        mappedTimelineSemantics: simulation.mappedTimelineSemantics,
        ...(simulation.productionQualified !== undefined && {
          productionQualified: simulation.productionQualified,
        }),
        ...(simulation.provenance && {
          provenance: {
            ...(simulation.provenance.camera && {
              camera: source(simulation.provenance.camera),
            }),
            ...(simulation.provenance.encoder && {
              encoder: source(simulation.provenance.encoder),
            }),
            ...(simulation.provenance.clock && {
              clock: source(simulation.provenance.clock),
            }),
          },
        }),
      },
    }),
  });
}

export function decodeRecordingSeal(bytes: Uint8Array): unknown {
  const { files } = decode(RecordingSealSchema, bytes);
  return validatedProjection("http.recording-seal.v1", {
    files: files.map(({ fileId, role, sha256, required, sizeBytes }) => ({
      fileId,
      role,
      sha256,
      sizeBytes: sizeBytes.toString(),
      ...(required !== undefined && { required }),
    })),
  });
}

export function encodeRecordingSuccess(
  requestId: string,
  view: RecordingView,
  collectionPermissionRef?: string,
): Uint8Array<ArrayBuffer> {
  const v2 = toRecordingV2(view);
  const { simulation, ...fields } =
    "simulation" in v2 ? v2 : { ...v2, simulation: undefined };
  const recording = {
    ...fields,
    files: fields.files.map((file) => ({
      ...file,
      sizeBytes: BigInt(file.sizeBytes),
    })),
    ...(simulation && {
      simulation: {
        qualification: simulation.qualification,
        mappedTimelineSemantics: simulation.mappedTimelineSemantics,
        productionQualified: simulation.productionQualified,
        provenance: simulation.provenance,
      },
    }),
  };
  return toBinary(
    RecordingSuccessSchema,
    create(RecordingSuccessSchema, {
      requestId,
      data:
        collectionPermissionRef === undefined
          ? { case: "recording", value: recording }
          : {
              case: "registration",
              value: { recording, collectionPermissionRef },
            },
    }),
  );
}
