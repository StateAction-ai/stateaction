import {
  create,
  fromBinary,
  toBinary,
  type MessageInitShape,
} from "@bufbuild/protobuf";
import {
  DatasetBrowserSuccessSchema,
  DatasetCreateSchema,
  DatasetRenameSchema,
  type DatasetPickerItem,
} from "./proto/dataset_browser_pb.js";
import type {
  DatasetCreateRequest,
  DatasetUpdateRequest,
  DatasetView,
} from "./types.js";

export const DATASET_BROWSER_MEDIA_TYPE = "application/x-protobuf";
export type DatasetBrowserData = NonNullable<
  MessageInitShape<typeof DatasetBrowserSuccessSchema>["data"]
>;

export function encodeDatasetCreate(value: DatasetCreateRequest) {
  return toBinary(DatasetCreateSchema, create(DatasetCreateSchema, value));
}

export function decodeDatasetCreate(bytes: Uint8Array): DatasetCreateRequest {
  const { datasetId, name } = fromBinary(DatasetCreateSchema, bytes, {
    readUnknownFields: false,
  });
  return { datasetId, name };
}

export function encodeDatasetRename(value: DatasetUpdateRequest) {
  return toBinary(DatasetRenameSchema, create(DatasetRenameSchema, value));
}

export function decodeDatasetRename(bytes: Uint8Array): DatasetUpdateRequest {
  const { name, expectedRevision } = fromBinary(DatasetRenameSchema, bytes, {
    readUnknownFields: false,
  });
  return { name, expectedRevision };
}

export function encodeDatasetBrowserSuccess(
  data: DatasetBrowserData,
  requestId: string,
) {
  return toBinary(
    DatasetBrowserSuccessSchema,
    create(DatasetBrowserSuccessSchema, { requestId, data }),
  );
}

function dataFrom(bytes: Uint8Array) {
  const { requestId, data } = fromBinary(DatasetBrowserSuccessSchema, bytes, {
    readUnknownFields: false,
  });
  if (!requestId) throw new Error("Missing dataset browser request ID");
  return data;
}

const validRevision = (value: number) => value >= 1 && value <= 2147483647;

export function decodeDatasetBrowserView(bytes: Uint8Array): DatasetView {
  const data = dataFrom(bytes);
  if (data.case !== "view") throw new Error("Expected dataset view");
  const {
    datasetId,
    name,
    clipCount,
    durationNs,
    containsImported,
    revision,
    createdAt,
  } = data.value;
  if (
    !datasetId ||
    !name ||
    clipCount === undefined ||
    clipCount > BigInt(Number.MAX_SAFE_INTEGER) ||
    !/^\d+$/.test(durationNs) ||
    (containsImported !== undefined && !containsImported) ||
    (revision !== undefined && !validRevision(revision)) ||
    (createdAt !== undefined && !createdAt)
  )
    throw new Error("Invalid dataset view");
  return {
    datasetId,
    name,
    clipCount: Number(clipCount),
    durationNs,
    ...(containsImported ? { containsImported: true } : {}),
    ...(revision === undefined ? {} : { revision }),
    ...(createdAt === undefined ? {} : { createdAt }),
  };
}

export function decodeDatasetCreated(bytes: Uint8Array) {
  const data = dataFrom(bytes);
  if (
    data.case !== "created" ||
    !data.value.datasetId ||
    !validRevision(data.value.revision)
  )
    throw new Error("Invalid dataset creation receipt");
  return { datasetId: data.value.datasetId, revision: data.value.revision };
}

export function decodeDatasetRenamed(bytes: Uint8Array) {
  const data = dataFrom(bytes);
  if (data.case !== "renamed" || !validRevision(data.value.revision))
    throw new Error("Invalid dataset rename receipt");
  return { revision: data.value.revision };
}

function pickerItem({
  datasetId,
  name,
  revision,
  member,
  shared,
}: DatasetPickerItem) {
  if (
    !datasetId ||
    !name ||
    !validRevision(revision) ||
    member === undefined ||
    shared === undefined
  )
    throw new Error("Invalid dataset picker item");
  return { datasetId, name, revision, member, shared };
}

export function decodeDatasetPicker(bytes: Uint8Array) {
  const data = dataFrom(bytes);
  if (
    data.case !== "picker" ||
    data.value.exactMatch === undefined ||
    data.value.matches.length > 50 ||
    data.value.saved.length > 100
  )
    throw new Error("Invalid dataset picker result");
  return {
    matches: data.value.matches.map(pickerItem),
    saved: data.value.saved.map(pickerItem),
    exactMatch: data.value.exactMatch,
  };
}
