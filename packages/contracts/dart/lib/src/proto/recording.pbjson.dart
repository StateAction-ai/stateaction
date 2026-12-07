// This is a generated file - do not edit.
//
// Generated from recording.proto.

// @dart = 3.3

// ignore_for_file: annotate_overrides, camel_case_types, comment_references
// ignore_for_file: constant_identifier_names
// ignore_for_file: curly_braces_in_flow_control_structures
// ignore_for_file: deprecated_member_use_from_same_package, library_prefixes
// ignore_for_file: non_constant_identifier_names, prefer_relative_imports
// ignore_for_file: unused_import

import 'dart:convert' as $convert;
import 'dart:core' as $core;
import 'dart:typed_data' as $typed_data;

@$core.Deprecated('Use deviceDescriptor instead')
const Device$json = {
  '1': 'Device',
  '2': [
    {'1': 'model', '3': 1, '4': 1, '5': 9, '10': 'model'},
    {'1': 'os_version', '3': 2, '4': 1, '5': 9, '10': 'osVersion'},
    {'1': 'app_version', '3': 3, '4': 1, '5': 9, '10': 'appVersion'},
  ],
};

/// Descriptor for `Device`. Decode as a `google.protobuf.DescriptorProto`.
final $typed_data.Uint8List deviceDescriptor = $convert.base64Decode(
    'CgZEZXZpY2USFAoFbW9kZWwYASABKAlSBW1vZGVsEh0KCm9zX3ZlcnNpb24YAiABKAlSCW9zVm'
    'Vyc2lvbhIfCgthcHBfdmVyc2lvbhgDIAEoCVIKYXBwVmVyc2lvbg==');

@$core.Deprecated('Use provenanceSourceDescriptor instead')
const ProvenanceSource$json = {
  '1': 'ProvenanceSource',
  '2': [
    {'1': 'status', '3': 1, '4': 1, '5': 9, '10': 'status'},
    {'1': 'label', '3': 2, '4': 1, '5': 9, '9': 0, '10': 'label', '17': true},
  ],
  '8': [
    {'1': '_label'},
  ],
};

/// Descriptor for `ProvenanceSource`. Decode as a `google.protobuf.DescriptorProto`.
final $typed_data.Uint8List provenanceSourceDescriptor = $convert.base64Decode(
    'ChBQcm92ZW5hbmNlU291cmNlEhYKBnN0YXR1cxgBIAEoCVIGc3RhdHVzEhkKBWxhYmVsGAIgAS'
    'gJSABSBWxhYmVsiAEBQggKBl9sYWJlbA==');

@$core.Deprecated('Use provenanceDescriptor instead')
const Provenance$json = {
  '1': 'Provenance',
  '2': [
    {
      '1': 'camera',
      '3': 1,
      '4': 1,
      '5': 11,
      '6': '.stateaction.capture.ProvenanceSource',
      '10': 'camera'
    },
    {
      '1': 'encoder',
      '3': 2,
      '4': 1,
      '5': 11,
      '6': '.stateaction.capture.ProvenanceSource',
      '10': 'encoder'
    },
    {
      '1': 'clock',
      '3': 3,
      '4': 1,
      '5': 11,
      '6': '.stateaction.capture.ProvenanceSource',
      '10': 'clock'
    },
  ],
};

/// Descriptor for `Provenance`. Decode as a `google.protobuf.DescriptorProto`.
final $typed_data.Uint8List provenanceDescriptor = $convert.base64Decode(
    'CgpQcm92ZW5hbmNlEj0KBmNhbWVyYRgBIAEoCzIlLnN0YXRlYWN0aW9uLmNhcHR1cmUuUHJvdm'
    'VuYW5jZVNvdXJjZVIGY2FtZXJhEj8KB2VuY29kZXIYAiABKAsyJS5zdGF0ZWFjdGlvbi5jYXB0'
    'dXJlLlByb3ZlbmFuY2VTb3VyY2VSB2VuY29kZXISOwoFY2xvY2sYAyABKAsyJS5zdGF0ZWFjdG'
    'lvbi5jYXB0dXJlLlByb3ZlbmFuY2VTb3VyY2VSBWNsb2Nr');

@$core.Deprecated('Use simulationProvenanceDescriptor instead')
const SimulationProvenance$json = {
  '1': 'SimulationProvenance',
  '2': [
    {'1': 'qualification', '3': 1, '4': 1, '5': 9, '10': 'qualification'},
    {
      '1': 'mapped_timeline_semantics',
      '3': 2,
      '4': 1,
      '5': 9,
      '10': 'mappedTimelineSemantics'
    },
    {
      '1': 'production_qualified',
      '3': 3,
      '4': 1,
      '5': 8,
      '9': 0,
      '10': 'productionQualified',
      '17': true
    },
    {
      '1': 'provenance',
      '3': 4,
      '4': 1,
      '5': 11,
      '6': '.stateaction.capture.Provenance',
      '10': 'provenance'
    },
  ],
  '8': [
    {'1': '_production_qualified'},
  ],
};

/// Descriptor for `SimulationProvenance`. Decode as a `google.protobuf.DescriptorProto`.
final $typed_data.Uint8List simulationProvenanceDescriptor = $convert.base64Decode(
    'ChRTaW11bGF0aW9uUHJvdmVuYW5jZRIkCg1xdWFsaWZpY2F0aW9uGAEgASgJUg1xdWFsaWZpY2'
    'F0aW9uEjoKGW1hcHBlZF90aW1lbGluZV9zZW1hbnRpY3MYAiABKAlSF21hcHBlZFRpbWVsaW5l'
    'U2VtYW50aWNzEjYKFHByb2R1Y3Rpb25fcXVhbGlmaWVkGAMgASgISABSE3Byb2R1Y3Rpb25RdW'
    'FsaWZpZWSIAQESPwoKcHJvdmVuYW5jZRgEIAEoCzIfLnN0YXRlYWN0aW9uLmNhcHR1cmUuUHJv'
    'dmVuYW5jZVIKcHJvdmVuYW5jZUIXChVfcHJvZHVjdGlvbl9xdWFsaWZpZWQ=');

@$core.Deprecated('Use recordingCreateDescriptor instead')
const RecordingCreate$json = {
  '1': 'RecordingCreate',
  '2': [
    {
      '1': 'client_recording_id',
      '3': 1,
      '4': 1,
      '5': 9,
      '10': 'clientRecordingId'
    },
    {'1': 'capture_format', '3': 2, '4': 1, '5': 9, '10': 'captureFormat'},
    {'1': 'rgb_profile', '3': 3, '4': 1, '5': 9, '10': 'rgbProfile'},
    {'1': 'started_at', '3': 4, '4': 1, '5': 9, '10': 'startedAt'},
    {
      '1': 'device',
      '3': 5,
      '4': 1,
      '5': 11,
      '6': '.stateaction.capture.Device',
      '10': 'device'
    },
    {
      '1': 'simulation',
      '3': 6,
      '4': 1,
      '5': 11,
      '6': '.stateaction.capture.SimulationProvenance',
      '10': 'simulation'
    },
  ],
};

/// Descriptor for `RecordingCreate`. Decode as a `google.protobuf.DescriptorProto`.
final $typed_data.Uint8List recordingCreateDescriptor = $convert.base64Decode(
    'Cg9SZWNvcmRpbmdDcmVhdGUSLgoTY2xpZW50X3JlY29yZGluZ19pZBgBIAEoCVIRY2xpZW50Um'
    'Vjb3JkaW5nSWQSJQoOY2FwdHVyZV9mb3JtYXQYAiABKAlSDWNhcHR1cmVGb3JtYXQSHwoLcmdi'
    'X3Byb2ZpbGUYAyABKAlSCnJnYlByb2ZpbGUSHQoKc3RhcnRlZF9hdBgEIAEoCVIJc3RhcnRlZE'
    'F0EjMKBmRldmljZRgFIAEoCzIbLnN0YXRlYWN0aW9uLmNhcHR1cmUuRGV2aWNlUgZkZXZpY2US'
    'SQoKc2ltdWxhdGlvbhgGIAEoCzIpLnN0YXRlYWN0aW9uLmNhcHR1cmUuU2ltdWxhdGlvblByb3'
    'ZlbmFuY2VSCnNpbXVsYXRpb24=');

@$core.Deprecated('Use inventoryFileDescriptor instead')
const InventoryFile$json = {
  '1': 'InventoryFile',
  '2': [
    {'1': 'file_id', '3': 1, '4': 1, '5': 9, '10': 'fileId'},
    {'1': 'role', '3': 2, '4': 1, '5': 9, '10': 'role'},
    {'1': 'size_bytes', '3': 3, '4': 1, '5': 4, '10': 'sizeBytes'},
    {'1': 'sha256', '3': 4, '4': 1, '5': 9, '10': 'sha256'},
    {
      '1': 'required',
      '3': 5,
      '4': 1,
      '5': 8,
      '9': 0,
      '10': 'required',
      '17': true
    },
  ],
  '8': [
    {'1': '_required'},
  ],
};

/// Descriptor for `InventoryFile`. Decode as a `google.protobuf.DescriptorProto`.
final $typed_data.Uint8List inventoryFileDescriptor = $convert.base64Decode(
    'Cg1JbnZlbnRvcnlGaWxlEhcKB2ZpbGVfaWQYASABKAlSBmZpbGVJZBISCgRyb2xlGAIgASgJUg'
    'Ryb2xlEh0KCnNpemVfYnl0ZXMYAyABKARSCXNpemVCeXRlcxIWCgZzaGEyNTYYBCABKAlSBnNo'
    'YTI1NhIfCghyZXF1aXJlZBgFIAEoCEgAUghyZXF1aXJlZIgBAUILCglfcmVxdWlyZWQ=');

@$core.Deprecated('Use recordingSealDescriptor instead')
const RecordingSeal$json = {
  '1': 'RecordingSeal',
  '2': [
    {
      '1': 'files',
      '3': 1,
      '4': 3,
      '5': 11,
      '6': '.stateaction.capture.InventoryFile',
      '10': 'files'
    },
  ],
};

/// Descriptor for `RecordingSeal`. Decode as a `google.protobuf.DescriptorProto`.
final $typed_data.Uint8List recordingSealDescriptor = $convert.base64Decode(
    'Cg1SZWNvcmRpbmdTZWFsEjgKBWZpbGVzGAEgAygLMiIuc3RhdGVhY3Rpb24uY2FwdHVyZS5Jbn'
    'ZlbnRvcnlGaWxlUgVmaWxlcw==');

@$core.Deprecated('Use recordingFileDescriptor instead')
const RecordingFile$json = {
  '1': 'RecordingFile',
  '2': [
    {'1': 'file_id', '3': 1, '4': 1, '5': 9, '10': 'fileId'},
    {'1': 'role', '3': 2, '4': 1, '5': 9, '10': 'role'},
    {'1': 'size_bytes', '3': 3, '4': 1, '5': 4, '10': 'sizeBytes'},
    {'1': 'sha256', '3': 4, '4': 1, '5': 9, '10': 'sha256'},
    {
      '1': 'required',
      '3': 5,
      '4': 1,
      '5': 8,
      '9': 0,
      '10': 'required',
      '17': true
    },
    {'1': 'state', '3': 6, '4': 1, '5': 9, '10': 'state'},
  ],
  '8': [
    {'1': '_required'},
  ],
};

/// Descriptor for `RecordingFile`. Decode as a `google.protobuf.DescriptorProto`.
final $typed_data.Uint8List recordingFileDescriptor = $convert.base64Decode(
    'Cg1SZWNvcmRpbmdGaWxlEhcKB2ZpbGVfaWQYASABKAlSBmZpbGVJZBISCgRyb2xlGAIgASgJUg'
    'Ryb2xlEh0KCnNpemVfYnl0ZXMYAyABKARSCXNpemVCeXRlcxIWCgZzaGEyNTYYBCABKAlSBnNo'
    'YTI1NhIfCghyZXF1aXJlZBgFIAEoCEgAUghyZXF1aXJlZIgBARIUCgVzdGF0ZRgGIAEoCVIFc3'
    'RhdGVCCwoJX3JlcXVpcmVk');

@$core.Deprecated('Use recordingDescriptor instead')
const Recording$json = {
  '1': 'Recording',
  '2': [
    {'1': 'recording_id', '3': 1, '4': 1, '5': 9, '10': 'recordingId'},
    {
      '1': 'client_recording_id',
      '3': 2,
      '4': 1,
      '5': 9,
      '10': 'clientRecordingId'
    },
    {'1': 'owner_user_id', '3': 3, '4': 1, '5': 9, '10': 'ownerUserId'},
    {'1': 'status', '3': 4, '4': 1, '5': 9, '10': 'status'},
    {'1': 'rgb_profile', '3': 5, '4': 1, '5': 9, '10': 'rgbProfile'},
    {'1': 'created_at', '3': 6, '4': 1, '5': 9, '10': 'createdAt'},
    {
      '1': 'files',
      '3': 7,
      '4': 3,
      '5': 11,
      '6': '.stateaction.capture.RecordingFile',
      '10': 'files'
    },
    {
      '1': 'missing_required_roles',
      '3': 8,
      '4': 3,
      '5': 9,
      '10': 'missingRequiredRoles'
    },
    {
      '1': 'simulation',
      '3': 9,
      '4': 1,
      '5': 11,
      '6': '.stateaction.capture.SimulationProvenance',
      '10': 'simulation'
    },
  ],
};

/// Descriptor for `Recording`. Decode as a `google.protobuf.DescriptorProto`.
final $typed_data.Uint8List recordingDescriptor = $convert.base64Decode(
    'CglSZWNvcmRpbmcSIQoMcmVjb3JkaW5nX2lkGAEgASgJUgtyZWNvcmRpbmdJZBIuChNjbGllbn'
    'RfcmVjb3JkaW5nX2lkGAIgASgJUhFjbGllbnRSZWNvcmRpbmdJZBIiCg1vd25lcl91c2VyX2lk'
    'GAMgASgJUgtvd25lclVzZXJJZBIWCgZzdGF0dXMYBCABKAlSBnN0YXR1cxIfCgtyZ2JfcHJvZm'
    'lsZRgFIAEoCVIKcmdiUHJvZmlsZRIdCgpjcmVhdGVkX2F0GAYgASgJUgljcmVhdGVkQXQSOAoF'
    'ZmlsZXMYByADKAsyIi5zdGF0ZWFjdGlvbi5jYXB0dXJlLlJlY29yZGluZ0ZpbGVSBWZpbGVzEj'
    'QKFm1pc3NpbmdfcmVxdWlyZWRfcm9sZXMYCCADKAlSFG1pc3NpbmdSZXF1aXJlZFJvbGVzEkkK'
    'CnNpbXVsYXRpb24YCSABKAsyKS5zdGF0ZWFjdGlvbi5jYXB0dXJlLlNpbXVsYXRpb25Qcm92ZW'
    '5hbmNlUgpzaW11bGF0aW9u');

@$core.Deprecated('Use recordingRegistrationDescriptor instead')
const RecordingRegistration$json = {
  '1': 'RecordingRegistration',
  '2': [
    {
      '1': 'recording',
      '3': 1,
      '4': 1,
      '5': 11,
      '6': '.stateaction.capture.Recording',
      '10': 'recording'
    },
    {
      '1': 'collection_permission_ref',
      '3': 2,
      '4': 1,
      '5': 9,
      '10': 'collectionPermissionRef'
    },
  ],
};

/// Descriptor for `RecordingRegistration`. Decode as a `google.protobuf.DescriptorProto`.
final $typed_data.Uint8List recordingRegistrationDescriptor = $convert.base64Decode(
    'ChVSZWNvcmRpbmdSZWdpc3RyYXRpb24SPAoJcmVjb3JkaW5nGAEgASgLMh4uc3RhdGVhY3Rpb2'
    '4uY2FwdHVyZS5SZWNvcmRpbmdSCXJlY29yZGluZxI6Chljb2xsZWN0aW9uX3Blcm1pc3Npb25f'
    'cmVmGAIgASgJUhdjb2xsZWN0aW9uUGVybWlzc2lvblJlZg==');

@$core.Deprecated('Use recordingSuccessDescriptor instead')
const RecordingSuccess$json = {
  '1': 'RecordingSuccess',
  '2': [
    {'1': 'request_id', '3': 1, '4': 1, '5': 9, '10': 'requestId'},
    {
      '1': 'registration',
      '3': 2,
      '4': 1,
      '5': 11,
      '6': '.stateaction.capture.RecordingRegistration',
      '9': 0,
      '10': 'registration'
    },
    {
      '1': 'recording',
      '3': 3,
      '4': 1,
      '5': 11,
      '6': '.stateaction.capture.Recording',
      '9': 0,
      '10': 'recording'
    },
  ],
  '8': [
    {'1': 'data'},
  ],
};

/// Descriptor for `RecordingSuccess`. Decode as a `google.protobuf.DescriptorProto`.
final $typed_data.Uint8List recordingSuccessDescriptor = $convert.base64Decode(
    'ChBSZWNvcmRpbmdTdWNjZXNzEh0KCnJlcXVlc3RfaWQYASABKAlSCXJlcXVlc3RJZBJQCgxyZW'
    'dpc3RyYXRpb24YAiABKAsyKi5zdGF0ZWFjdGlvbi5jYXB0dXJlLlJlY29yZGluZ1JlZ2lzdHJh'
    'dGlvbkgAUgxyZWdpc3RyYXRpb24SPgoJcmVjb3JkaW5nGAMgASgLMh4uc3RhdGVhY3Rpb24uY2'
    'FwdHVyZS5SZWNvcmRpbmdIAFIJcmVjb3JkaW5nQgYKBGRhdGE=');
