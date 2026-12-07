// This is a generated file - do not edit.
//
// Generated from me.proto.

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

@$core.Deprecated('Use meDescriptor instead')
const Me$json = {
  '1': 'Me',
  '2': [
    {'1': 'request_id', '3': 1, '4': 1, '5': 9, '10': 'requestId'},
    {
      '1': 'user',
      '3': 2,
      '4': 1,
      '5': 11,
      '6': '.stateaction.capture.Me.User',
      '10': 'user'
    },
    {
      '1': 'access',
      '3': 3,
      '4': 1,
      '5': 11,
      '6': '.stateaction.capture.Me.Access',
      '10': 'access'
    },
    {
      '1': 'session',
      '3': 4,
      '4': 1,
      '5': 11,
      '6': '.stateaction.capture.Me.Session',
      '10': 'session'
    },
  ],
  '3': [Me_User$json, Me_Access$json, Me_Session$json],
};

@$core.Deprecated('Use meDescriptor instead')
const Me_User$json = {
  '1': 'User',
  '2': [
    {'1': 'id', '3': 1, '4': 1, '5': 9, '10': 'id'},
    {'1': 'email', '3': 2, '4': 1, '5': 9, '10': 'email'},
    {'1': 'name', '3': 3, '4': 1, '5': 9, '9': 0, '10': 'name', '17': true},
  ],
  '8': [
    {'1': '_name'},
  ],
};

@$core.Deprecated('Use meDescriptor instead')
const Me_Access$json = {
  '1': 'Access',
  '2': [
    {'1': 'status', '3': 1, '4': 1, '5': 9, '10': 'status'},
    {'1': 'roles', '3': 2, '4': 3, '5': 9, '10': 'roles'},
  ],
};

@$core.Deprecated('Use meDescriptor instead')
const Me_Session$json = {
  '1': 'Session',
  '2': [
    {'1': 'expires_at', '3': 1, '4': 1, '5': 9, '10': 'expiresAt'},
  ],
};

/// Descriptor for `Me`. Decode as a `google.protobuf.DescriptorProto`.
final $typed_data.Uint8List meDescriptor = $convert.base64Decode(
    'CgJNZRIdCgpyZXF1ZXN0X2lkGAEgASgJUglyZXF1ZXN0SWQSMAoEdXNlchgCIAEoCzIcLnN0YX'
    'RlYWN0aW9uLmNhcHR1cmUuTWUuVXNlclIEdXNlchI2CgZhY2Nlc3MYAyABKAsyHi5zdGF0ZWFj'
    'dGlvbi5jYXB0dXJlLk1lLkFjY2Vzc1IGYWNjZXNzEjkKB3Nlc3Npb24YBCABKAsyHy5zdGF0ZW'
    'FjdGlvbi5jYXB0dXJlLk1lLlNlc3Npb25SB3Nlc3Npb24aTgoEVXNlchIOCgJpZBgBIAEoCVIC'
    'aWQSFAoFZW1haWwYAiABKAlSBWVtYWlsEhcKBG5hbWUYAyABKAlIAFIEbmFtZYgBAUIHCgVfbm'
    'FtZRo2CgZBY2Nlc3MSFgoGc3RhdHVzGAEgASgJUgZzdGF0dXMSFAoFcm9sZXMYAiADKAlSBXJv'
    'bGVzGigKB1Nlc3Npb24SHQoKZXhwaXJlc19hdBgBIAEoCVIJZXhwaXJlc0F0');
