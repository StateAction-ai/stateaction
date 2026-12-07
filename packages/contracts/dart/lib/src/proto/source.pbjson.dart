// This is a generated file - do not edit.
//
// Generated from source.proto.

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

@$core.Deprecated('Use captureChannelDescriptor instead')
const CaptureChannel$json = {
  '1': 'CaptureChannel',
  '2': [
    {'1': 'topic', '3': 1, '4': 1, '5': 9, '10': 'topic'},
    {'1': 'message_encoding', '3': 2, '4': 1, '5': 9, '10': 'messageEncoding'},
    {'1': 'schema_name', '3': 3, '4': 1, '5': 9, '10': 'schemaName'},
    {'1': 'clock_domain', '3': 4, '4': 1, '5': 9, '10': 'clockDomain'},
    {
      '1': 'message_count',
      '3': 5,
      '4': 1,
      '5': 4,
      '9': 0,
      '10': 'messageCount',
      '17': true
    },
  ],
  '8': [
    {'1': '_message_count'},
  ],
};

/// Descriptor for `CaptureChannel`. Decode as a `google.protobuf.DescriptorProto`.
final $typed_data.Uint8List captureChannelDescriptor = $convert.base64Decode(
    'Cg5DYXB0dXJlQ2hhbm5lbBIUCgV0b3BpYxgBIAEoCVIFdG9waWMSKQoQbWVzc2FnZV9lbmNvZG'
    'luZxgCIAEoCVIPbWVzc2FnZUVuY29kaW5nEh8KC3NjaGVtYV9uYW1lGAMgASgJUgpzY2hlbWFO'
    'YW1lEiEKDGNsb2NrX2RvbWFpbhgEIAEoCVILY2xvY2tEb21haW4SKAoNbWVzc2FnZV9jb3VudB'
    'gFIAEoBEgAUgxtZXNzYWdlQ291bnSIAQFCEAoOX21lc3NhZ2VfY291bnQ=');

@$core.Deprecated('Use sourceCountsDescriptor instead')
const SourceCounts$json = {
  '1': 'SourceCounts',
  '2': [
    {
      '1': 'video_frames',
      '3': 1,
      '4': 1,
      '5': 4,
      '9': 0,
      '10': 'videoFrames',
      '17': true
    },
    {
      '1': 'dropped_video_frames',
      '3': 2,
      '4': 1,
      '5': 4,
      '9': 1,
      '10': 'droppedVideoFrames',
      '17': true
    },
    {
      '1': 'motion_events',
      '3': 3,
      '4': 1,
      '5': 4,
      '9': 2,
      '10': 'motionEvents',
      '17': true
    },
  ],
  '8': [
    {'1': '_video_frames'},
    {'1': '_dropped_video_frames'},
    {'1': '_motion_events'},
  ],
};

/// Descriptor for `SourceCounts`. Decode as a `google.protobuf.DescriptorProto`.
final $typed_data.Uint8List sourceCountsDescriptor = $convert.base64Decode(
    'CgxTb3VyY2VDb3VudHMSJgoMdmlkZW9fZnJhbWVzGAEgASgESABSC3ZpZGVvRnJhbWVziAEBEj'
    'UKFGRyb3BwZWRfdmlkZW9fZnJhbWVzGAIgASgESAFSEmRyb3BwZWRWaWRlb0ZyYW1lc4gBARIo'
    'Cg1tb3Rpb25fZXZlbnRzGAMgASgESAJSDG1vdGlvbkV2ZW50c4gBAUIPCg1fdmlkZW9fZnJhbW'
    'VzQhcKFV9kcm9wcGVkX3ZpZGVvX2ZyYW1lc0IQCg5fbW90aW9uX2V2ZW50cw==');

@$core.Deprecated('Use recordingSourceDescriptor instead')
const RecordingSource$json = {
  '1': 'RecordingSource',
  '2': [
    {'1': 'kind', '3': 1, '4': 1, '5': 9, '10': 'kind'},
    {
      '1': 'client_recording_id',
      '3': 2,
      '4': 1,
      '5': 9,
      '10': 'clientRecordingId'
    },
    {'1': 'owner_user_id', '3': 3, '4': 1, '5': 9, '10': 'ownerUserId'},
    {'1': 'capture_format', '3': 4, '4': 1, '5': 9, '10': 'captureFormat'},
    {'1': 'rgb_profile', '3': 5, '4': 1, '5': 9, '10': 'rgbProfile'},
    {
      '1': 'capture_config_sha256',
      '3': 6,
      '4': 1,
      '5': 9,
      '10': 'captureConfigSha256'
    },
    {'1': 'close_status', '3': 7, '4': 1, '5': 9, '10': 'closeStatus'},
    {
      '1': 'files',
      '3': 8,
      '4': 3,
      '5': 11,
      '6': '.stateaction.capture.InventoryFile',
      '10': 'files'
    },
    {'1': 'clock_domains', '3': 9, '4': 3, '5': 9, '10': 'clockDomains'},
    {
      '1': 'channels',
      '3': 10,
      '4': 3,
      '5': 11,
      '6': '.stateaction.capture.CaptureChannel',
      '10': 'channels'
    },
    {
      '1': 'counts',
      '3': 11,
      '4': 1,
      '5': 11,
      '6': '.stateaction.capture.SourceCounts',
      '10': 'counts'
    },
    {
      '1': 'collection_permission_ref',
      '3': 12,
      '4': 1,
      '5': 9,
      '10': 'collectionPermissionRef'
    },
    {
      '1': 'source_verification',
      '3': 13,
      '4': 1,
      '5': 9,
      '10': 'sourceVerification'
    },
    {'1': 'recording_id', '3': 14, '4': 1, '5': 9, '10': 'recordingId'},
    {
      '1': 'simulation',
      '3': 15,
      '4': 1,
      '5': 11,
      '6': '.stateaction.capture.SimulationProvenance',
      '10': 'simulation'
    },
  ],
};

/// Descriptor for `RecordingSource`. Decode as a `google.protobuf.DescriptorProto`.
final $typed_data.Uint8List recordingSourceDescriptor = $convert.base64Decode(
    'Cg9SZWNvcmRpbmdTb3VyY2USEgoEa2luZBgBIAEoCVIEa2luZBIuChNjbGllbnRfcmVjb3JkaW'
    '5nX2lkGAIgASgJUhFjbGllbnRSZWNvcmRpbmdJZBIiCg1vd25lcl91c2VyX2lkGAMgASgJUgtv'
    'd25lclVzZXJJZBIlCg5jYXB0dXJlX2Zvcm1hdBgEIAEoCVINY2FwdHVyZUZvcm1hdBIfCgtyZ2'
    'JfcHJvZmlsZRgFIAEoCVIKcmdiUHJvZmlsZRIyChVjYXB0dXJlX2NvbmZpZ19zaGEyNTYYBiAB'
    'KAlSE2NhcHR1cmVDb25maWdTaGEyNTYSIQoMY2xvc2Vfc3RhdHVzGAcgASgJUgtjbG9zZVN0YX'
    'R1cxI4CgVmaWxlcxgIIAMoCzIiLnN0YXRlYWN0aW9uLmNhcHR1cmUuSW52ZW50b3J5RmlsZVIF'
    'ZmlsZXMSIwoNY2xvY2tfZG9tYWlucxgJIAMoCVIMY2xvY2tEb21haW5zEj8KCGNoYW5uZWxzGA'
    'ogAygLMiMuc3RhdGVhY3Rpb24uY2FwdHVyZS5DYXB0dXJlQ2hhbm5lbFIIY2hhbm5lbHMSOQoG'
    'Y291bnRzGAsgASgLMiEuc3RhdGVhY3Rpb24uY2FwdHVyZS5Tb3VyY2VDb3VudHNSBmNvdW50cx'
    'I6Chljb2xsZWN0aW9uX3Blcm1pc3Npb25fcmVmGAwgASgJUhdjb2xsZWN0aW9uUGVybWlzc2lv'
    'blJlZhIvChNzb3VyY2VfdmVyaWZpY2F0aW9uGA0gASgJUhJzb3VyY2VWZXJpZmljYXRpb24SIQ'
    'oMcmVjb3JkaW5nX2lkGA4gASgJUgtyZWNvcmRpbmdJZBJJCgpzaW11bGF0aW9uGA8gASgLMiku'
    'c3RhdGVhY3Rpb24uY2FwdHVyZS5TaW11bGF0aW9uUHJvdmVuYW5jZVIKc2ltdWxhdGlvbg==');
