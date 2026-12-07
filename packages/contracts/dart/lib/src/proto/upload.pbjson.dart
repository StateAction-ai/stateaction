// This is a generated file - do not edit.
//
// Generated from upload.proto.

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

@$core.Deprecated('Use sourceUploadCreateDescriptor instead')
const SourceUploadCreate$json = {
  '1': 'SourceUploadCreate',
  '2': [
    {'1': 'recording_id', '3': 1, '4': 1, '5': 9, '10': 'recordingId'},
    {'1': 'client_upload_id', '3': 2, '4': 1, '5': 9, '10': 'clientUploadId'},
    {'1': 'role', '3': 3, '4': 1, '5': 9, '10': 'role'},
    {'1': 'size_bytes', '3': 4, '4': 1, '5': 4, '10': 'sizeBytes'},
    {'1': 'sha256', '3': 5, '4': 1, '5': 9, '10': 'sha256'},
  ],
};

/// Descriptor for `SourceUploadCreate`. Decode as a `google.protobuf.DescriptorProto`.
final $typed_data.Uint8List sourceUploadCreateDescriptor = $convert.base64Decode(
    'ChJTb3VyY2VVcGxvYWRDcmVhdGUSIQoMcmVjb3JkaW5nX2lkGAEgASgJUgtyZWNvcmRpbmdJZB'
    'IoChBjbGllbnRfdXBsb2FkX2lkGAIgASgJUg5jbGllbnRVcGxvYWRJZBISCgRyb2xlGAMgASgJ'
    'UgRyb2xlEh0KCnNpemVfYnl0ZXMYBCABKARSCXNpemVCeXRlcxIWCgZzaGEyNTYYBSABKAlSBn'
    'NoYTI1Ng==');

@$core.Deprecated('Use jobOutputCreateDescriptor instead')
const JobOutputCreate$json = {
  '1': 'JobOutputCreate',
  '2': [
    {'1': 'slot', '3': 1, '4': 1, '5': 9, '10': 'slot'},
    {'1': 'role', '3': 2, '4': 1, '5': 9, '10': 'role'},
    {'1': 'size_bytes', '3': 3, '4': 1, '5': 4, '10': 'sizeBytes'},
    {'1': 'sha256', '3': 4, '4': 1, '5': 9, '10': 'sha256'},
  ],
};

/// Descriptor for `JobOutputCreate`. Decode as a `google.protobuf.DescriptorProto`.
final $typed_data.Uint8List jobOutputCreateDescriptor = $convert.base64Decode(
    'Cg9Kb2JPdXRwdXRDcmVhdGUSEgoEc2xvdBgBIAEoCVIEc2xvdBISCgRyb2xlGAIgASgJUgRyb2'
    'xlEh0KCnNpemVfYnl0ZXMYAyABKARSCXNpemVCeXRlcxIWCgZzaGEyNTYYBCABKAlSBnNoYTI1'
    'Ng==');

@$core.Deprecated('Use uploadTransitionDescriptor instead')
const UploadTransition$json = {
  '1': 'UploadTransition',
  '2': [
    {
      '1': 'expected_transport_epoch',
      '3': 1,
      '4': 1,
      '5': 13,
      '10': 'expectedTransportEpoch'
    },
  ],
};

/// Descriptor for `UploadTransition`. Decode as a `google.protobuf.DescriptorProto`.
final $typed_data.Uint8List uploadTransitionDescriptor = $convert.base64Decode(
    'ChBVcGxvYWRUcmFuc2l0aW9uEjgKGGV4cGVjdGVkX3RyYW5zcG9ydF9lcG9jaBgBIAEoDVIWZX'
    'hwZWN0ZWRUcmFuc3BvcnRFcG9jaA==');

@$core.Deprecated('Use uploadPlanDescriptor instead')
const UploadPlan$json = {
  '1': 'UploadPlan',
  '2': [
    {'1': 'file_id', '3': 1, '4': 1, '5': 9, '10': 'fileId'},
    {'1': 'recording_id', '3': 2, '4': 1, '5': 9, '10': 'recordingId'},
    {'1': 'role', '3': 3, '4': 1, '5': 9, '10': 'role'},
    {'1': 'size_bytes', '3': 4, '4': 1, '5': 4, '10': 'sizeBytes'},
    {'1': 'sha256', '3': 5, '4': 1, '5': 9, '10': 'sha256'},
    {'1': 'transport_epoch', '3': 6, '4': 1, '5': 13, '10': 'transportEpoch'},
    {'1': 'part_size_bytes', '3': 7, '4': 1, '5': 4, '10': 'partSizeBytes'},
    {'1': 'part_count', '3': 8, '4': 1, '5': 13, '10': 'partCount'},
    {'1': 'state', '3': 9, '4': 1, '5': 9, '10': 'state'},
    {
      '1': 'transport_expires_at',
      '3': 10,
      '4': 1,
      '5': 9,
      '10': 'transportExpiresAt'
    },
  ],
};

/// Descriptor for `UploadPlan`. Decode as a `google.protobuf.DescriptorProto`.
final $typed_data.Uint8List uploadPlanDescriptor = $convert.base64Decode(
    'CgpVcGxvYWRQbGFuEhcKB2ZpbGVfaWQYASABKAlSBmZpbGVJZBIhCgxyZWNvcmRpbmdfaWQYAi'
    'ABKAlSC3JlY29yZGluZ0lkEhIKBHJvbGUYAyABKAlSBHJvbGUSHQoKc2l6ZV9ieXRlcxgEIAEo'
    'BFIJc2l6ZUJ5dGVzEhYKBnNoYTI1NhgFIAEoCVIGc2hhMjU2EicKD3RyYW5zcG9ydF9lcG9jaB'
    'gGIAEoDVIOdHJhbnNwb3J0RXBvY2gSJgoPcGFydF9zaXplX2J5dGVzGAcgASgEUg1wYXJ0U2l6'
    'ZUJ5dGVzEh0KCnBhcnRfY291bnQYCCABKA1SCXBhcnRDb3VudBIUCgVzdGF0ZRgJIAEoCVIFc3'
    'RhdGUSMAoUdHJhbnNwb3J0X2V4cGlyZXNfYXQYCiABKAlSEnRyYW5zcG9ydEV4cGlyZXNBdA==');

@$core.Deprecated('Use partsSignDescriptor instead')
const PartsSign$json = {
  '1': 'PartsSign',
  '2': [
    {
      '1': 'expected_transport_epoch',
      '3': 1,
      '4': 1,
      '5': 13,
      '10': 'expectedTransportEpoch'
    },
    {'1': 'part_numbers', '3': 2, '4': 3, '5': 13, '10': 'partNumbers'},
  ],
};

/// Descriptor for `PartsSign`. Decode as a `google.protobuf.DescriptorProto`.
final $typed_data.Uint8List partsSignDescriptor = $convert.base64Decode(
    'CglQYXJ0c1NpZ24SOAoYZXhwZWN0ZWRfdHJhbnNwb3J0X2Vwb2NoGAEgASgNUhZleHBlY3RlZF'
    'RyYW5zcG9ydEVwb2NoEiEKDHBhcnRfbnVtYmVycxgCIAMoDVILcGFydE51bWJlcnM=');

@$core.Deprecated('Use signedPartDescriptor instead')
const SignedPart$json = {
  '1': 'SignedPart',
  '2': [
    {'1': 'part_number', '3': 1, '4': 1, '5': 13, '10': 'partNumber'},
    {'1': 'method', '3': 2, '4': 1, '5': 9, '10': 'method'},
    {'1': 'url', '3': 3, '4': 1, '5': 9, '10': 'url'},
    {
      '1': 'headers',
      '3': 4,
      '4': 3,
      '5': 11,
      '6': '.stateaction.capture.SignedPart.HeadersEntry',
      '10': 'headers'
    },
    {
      '1': 'offset_bytes',
      '3': 5,
      '4': 1,
      '5': 4,
      '9': 0,
      '10': 'offsetBytes',
      '17': true
    },
    {'1': 'length_bytes', '3': 6, '4': 1, '5': 4, '10': 'lengthBytes'},
    {'1': 'expires_at', '3': 7, '4': 1, '5': 9, '10': 'expiresAt'},
  ],
  '3': [SignedPart_HeadersEntry$json],
  '8': [
    {'1': '_offset_bytes'},
  ],
};

@$core.Deprecated('Use signedPartDescriptor instead')
const SignedPart_HeadersEntry$json = {
  '1': 'HeadersEntry',
  '2': [
    {'1': 'key', '3': 1, '4': 1, '5': 9, '10': 'key'},
    {'1': 'value', '3': 2, '4': 1, '5': 9, '10': 'value'},
  ],
  '7': {'7': true},
};

/// Descriptor for `SignedPart`. Decode as a `google.protobuf.DescriptorProto`.
final $typed_data.Uint8List signedPartDescriptor = $convert.base64Decode(
    'CgpTaWduZWRQYXJ0Eh8KC3BhcnRfbnVtYmVyGAEgASgNUgpwYXJ0TnVtYmVyEhYKBm1ldGhvZB'
    'gCIAEoCVIGbWV0aG9kEhAKA3VybBgDIAEoCVIDdXJsEkYKB2hlYWRlcnMYBCADKAsyLC5zdGF0'
    'ZWFjdGlvbi5jYXB0dXJlLlNpZ25lZFBhcnQuSGVhZGVyc0VudHJ5UgdoZWFkZXJzEiYKDG9mZn'
    'NldF9ieXRlcxgFIAEoBEgAUgtvZmZzZXRCeXRlc4gBARIhCgxsZW5ndGhfYnl0ZXMYBiABKARS'
    'C2xlbmd0aEJ5dGVzEh0KCmV4cGlyZXNfYXQYByABKAlSCWV4cGlyZXNBdBo6CgxIZWFkZXJzRW'
    '50cnkSEAoDa2V5GAEgASgJUgNrZXkSFAoFdmFsdWUYAiABKAlSBXZhbHVlOgI4AUIPCg1fb2Zm'
    'c2V0X2J5dGVz');

@$core.Deprecated('Use partsSignedDescriptor instead')
const PartsSigned$json = {
  '1': 'PartsSigned',
  '2': [
    {'1': 'transport_epoch', '3': 1, '4': 1, '5': 13, '10': 'transportEpoch'},
    {
      '1': 'parts',
      '3': 2,
      '4': 3,
      '5': 11,
      '6': '.stateaction.capture.SignedPart',
      '10': 'parts'
    },
  ],
};

/// Descriptor for `PartsSigned`. Decode as a `google.protobuf.DescriptorProto`.
final $typed_data.Uint8List partsSignedDescriptor = $convert.base64Decode(
    'CgtQYXJ0c1NpZ25lZBInCg90cmFuc3BvcnRfZXBvY2gYASABKA1SDnRyYW5zcG9ydEVwb2NoEj'
    'UKBXBhcnRzGAIgAygLMh8uc3RhdGVhY3Rpb24uY2FwdHVyZS5TaWduZWRQYXJ0UgVwYXJ0cw==');

@$core.Deprecated('Use partReceiptDescriptor instead')
const PartReceipt$json = {
  '1': 'PartReceipt',
  '2': [
    {'1': 'part_number', '3': 1, '4': 1, '5': 13, '10': 'partNumber'},
    {'1': 'etag', '3': 2, '4': 1, '5': 9, '10': 'etag'},
    {'1': 'size_bytes', '3': 3, '4': 1, '5': 4, '10': 'sizeBytes'},
  ],
};

/// Descriptor for `PartReceipt`. Decode as a `google.protobuf.DescriptorProto`.
final $typed_data.Uint8List partReceiptDescriptor = $convert.base64Decode(
    'CgtQYXJ0UmVjZWlwdBIfCgtwYXJ0X251bWJlchgBIAEoDVIKcGFydE51bWJlchISCgRldGFnGA'
    'IgASgJUgRldGFnEh0KCnNpemVfYnl0ZXMYAyABKARSCXNpemVCeXRlcw==');

@$core.Deprecated('Use partsReceiptsDescriptor instead')
const PartsReceipts$json = {
  '1': 'PartsReceipts',
  '2': [
    {
      '1': 'expected_transport_epoch',
      '3': 1,
      '4': 1,
      '5': 13,
      '10': 'expectedTransportEpoch'
    },
    {
      '1': 'receipts',
      '3': 2,
      '4': 3,
      '5': 11,
      '6': '.stateaction.capture.PartReceipt',
      '10': 'receipts'
    },
  ],
};

/// Descriptor for `PartsReceipts`. Decode as a `google.protobuf.DescriptorProto`.
final $typed_data.Uint8List partsReceiptsDescriptor = $convert.base64Decode(
    'Cg1QYXJ0c1JlY2VpcHRzEjgKGGV4cGVjdGVkX3RyYW5zcG9ydF9lcG9jaBgBIAEoDVIWZXhwZW'
    'N0ZWRUcmFuc3BvcnRFcG9jaBI8CghyZWNlaXB0cxgCIAMoCzIgLnN0YXRlYWN0aW9uLmNhcHR1'
    'cmUuUGFydFJlY2VpcHRSCHJlY2VpcHRz');

@$core.Deprecated('Use receiptsResultDescriptor instead')
const ReceiptsResult$json = {
  '1': 'ReceiptsResult',
  '2': [
    {'1': 'transport_epoch', '3': 1, '4': 1, '5': 13, '10': 'transportEpoch'},
    {'1': 'journaled', '3': 2, '4': 3, '5': 13, '10': 'journaled'},
    {
      '1': 'already_journaled',
      '3': 3,
      '4': 3,
      '5': 13,
      '10': 'alreadyJournaled'
    },
  ],
};

/// Descriptor for `ReceiptsResult`. Decode as a `google.protobuf.DescriptorProto`.
final $typed_data.Uint8List receiptsResultDescriptor = $convert.base64Decode(
    'Cg5SZWNlaXB0c1Jlc3VsdBInCg90cmFuc3BvcnRfZXBvY2gYASABKA1SDnRyYW5zcG9ydEVwb2'
    'NoEhwKCWpvdXJuYWxlZBgCIAMoDVIJam91cm5hbGVkEisKEWFscmVhZHlfam91cm5hbGVkGAMg'
    'AygNUhBhbHJlYWR5Sm91cm5hbGVk');

@$core.Deprecated('Use uploadSuccessDescriptor instead')
const UploadSuccess$json = {
  '1': 'UploadSuccess',
  '2': [
    {'1': 'request_id', '3': 1, '4': 1, '5': 9, '10': 'requestId'},
    {
      '1': 'plan',
      '3': 2,
      '4': 1,
      '5': 11,
      '6': '.stateaction.capture.UploadPlan',
      '9': 0,
      '10': 'plan'
    },
    {
      '1': 'signed',
      '3': 3,
      '4': 1,
      '5': 11,
      '6': '.stateaction.capture.PartsSigned',
      '9': 0,
      '10': 'signed'
    },
    {
      '1': 'receipts',
      '3': 4,
      '4': 1,
      '5': 11,
      '6': '.stateaction.capture.ReceiptsResult',
      '9': 0,
      '10': 'receipts'
    },
  ],
  '8': [
    {'1': 'data'},
  ],
};

/// Descriptor for `UploadSuccess`. Decode as a `google.protobuf.DescriptorProto`.
final $typed_data.Uint8List uploadSuccessDescriptor = $convert.base64Decode(
    'Cg1VcGxvYWRTdWNjZXNzEh0KCnJlcXVlc3RfaWQYASABKAlSCXJlcXVlc3RJZBI1CgRwbGFuGA'
    'IgASgLMh8uc3RhdGVhY3Rpb24uY2FwdHVyZS5VcGxvYWRQbGFuSABSBHBsYW4SOgoGc2lnbmVk'
    'GAMgASgLMiAuc3RhdGVhY3Rpb24uY2FwdHVyZS5QYXJ0c1NpZ25lZEgAUgZzaWduZWQSQQoIcm'
    'VjZWlwdHMYBCABKAsyIy5zdGF0ZWFjdGlvbi5jYXB0dXJlLlJlY2VpcHRzUmVzdWx0SABSCHJl'
    'Y2VpcHRzQgYKBGRhdGE=');
