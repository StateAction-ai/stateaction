// This is a generated file - do not edit.
//
// Generated from upload.proto.

// @dart = 3.3

// ignore_for_file: annotate_overrides, camel_case_types, comment_references
// ignore_for_file: constant_identifier_names
// ignore_for_file: curly_braces_in_flow_control_structures
// ignore_for_file: deprecated_member_use_from_same_package, library_prefixes
// ignore_for_file: non_constant_identifier_names, prefer_relative_imports

import 'dart:core' as $core;

import 'package:fixnum/fixnum.dart' as $fixnum;
import 'package:protobuf/protobuf.dart' as $pb;

export 'package:protobuf/protobuf.dart' show GeneratedMessageGenericExtensions;

class SourceUploadCreate extends $pb.GeneratedMessage {
  factory SourceUploadCreate({
    $core.String? recordingId,
    $core.String? clientUploadId,
    $core.String? role,
    $fixnum.Int64? sizeBytes,
    $core.String? sha256,
  }) {
    final result = create();
    if (recordingId != null) result.recordingId = recordingId;
    if (clientUploadId != null) result.clientUploadId = clientUploadId;
    if (role != null) result.role = role;
    if (sizeBytes != null) result.sizeBytes = sizeBytes;
    if (sha256 != null) result.sha256 = sha256;
    return result;
  }

  SourceUploadCreate._();

  factory SourceUploadCreate.fromBuffer($core.List<$core.int> data,
          [$pb.ExtensionRegistry registry = $pb.ExtensionRegistry.EMPTY]) =>
      create()..mergeFromBuffer(data, registry);
  factory SourceUploadCreate.fromJson($core.String json,
          [$pb.ExtensionRegistry registry = $pb.ExtensionRegistry.EMPTY]) =>
      create()..mergeFromJson(json, registry);

  static final $pb.BuilderInfo _i = $pb.BuilderInfo(
      _omitMessageNames ? '' : 'SourceUploadCreate',
      package:
          const $pb.PackageName(_omitMessageNames ? '' : 'stateaction.capture'),
      createEmptyInstance: create)
    ..aOS(1, _omitFieldNames ? '' : 'recordingId')
    ..aOS(2, _omitFieldNames ? '' : 'clientUploadId')
    ..aOS(3, _omitFieldNames ? '' : 'role')
    ..a<$fixnum.Int64>(
        4, _omitFieldNames ? '' : 'sizeBytes', $pb.PbFieldType.OU6,
        defaultOrMaker: $fixnum.Int64.ZERO)
    ..aOS(5, _omitFieldNames ? '' : 'sha256')
    ..hasRequiredFields = false;

  @$core.Deprecated('See https://github.com/google/protobuf.dart/issues/998.')
  SourceUploadCreate clone() => deepCopy();
  @$core.Deprecated('See https://github.com/google/protobuf.dart/issues/998.')
  SourceUploadCreate copyWith(void Function(SourceUploadCreate) updates) =>
      super.copyWith((message) => updates(message as SourceUploadCreate))
          as SourceUploadCreate;

  @$core.override
  $pb.BuilderInfo get info_ => _i;

  @$core.pragma('dart2js:noInline')
  static SourceUploadCreate create() => SourceUploadCreate._();
  @$core.override
  SourceUploadCreate createEmptyInstance() => create();
  @$core.pragma('dart2js:noInline')
  static SourceUploadCreate getDefault() => _defaultInstance ??=
      $pb.GeneratedMessage.$_defaultFor<SourceUploadCreate>(create);
  static SourceUploadCreate? _defaultInstance;

  @$pb.TagNumber(1)
  $core.String get recordingId => $_getSZ(0);
  @$pb.TagNumber(1)
  set recordingId($core.String value) => $_setString(0, value);
  @$pb.TagNumber(1)
  $core.bool hasRecordingId() => $_has(0);
  @$pb.TagNumber(1)
  void clearRecordingId() => $_clearField(1);

  @$pb.TagNumber(2)
  $core.String get clientUploadId => $_getSZ(1);
  @$pb.TagNumber(2)
  set clientUploadId($core.String value) => $_setString(1, value);
  @$pb.TagNumber(2)
  $core.bool hasClientUploadId() => $_has(1);
  @$pb.TagNumber(2)
  void clearClientUploadId() => $_clearField(2);

  @$pb.TagNumber(3)
  $core.String get role => $_getSZ(2);
  @$pb.TagNumber(3)
  set role($core.String value) => $_setString(2, value);
  @$pb.TagNumber(3)
  $core.bool hasRole() => $_has(2);
  @$pb.TagNumber(3)
  void clearRole() => $_clearField(3);

  @$pb.TagNumber(4)
  $fixnum.Int64 get sizeBytes => $_getI64(3);
  @$pb.TagNumber(4)
  set sizeBytes($fixnum.Int64 value) => $_setInt64(3, value);
  @$pb.TagNumber(4)
  $core.bool hasSizeBytes() => $_has(3);
  @$pb.TagNumber(4)
  void clearSizeBytes() => $_clearField(4);

  @$pb.TagNumber(5)
  $core.String get sha256 => $_getSZ(4);
  @$pb.TagNumber(5)
  set sha256($core.String value) => $_setString(4, value);
  @$pb.TagNumber(5)
  $core.bool hasSha256() => $_has(4);
  @$pb.TagNumber(5)
  void clearSha256() => $_clearField(5);
}

/// The job ID is bound by the URL and the authenticated worker capability.
class JobOutputCreate extends $pb.GeneratedMessage {
  factory JobOutputCreate({
    $core.String? slot,
    $core.String? role,
    $fixnum.Int64? sizeBytes,
    $core.String? sha256,
  }) {
    final result = create();
    if (slot != null) result.slot = slot;
    if (role != null) result.role = role;
    if (sizeBytes != null) result.sizeBytes = sizeBytes;
    if (sha256 != null) result.sha256 = sha256;
    return result;
  }

  JobOutputCreate._();

  factory JobOutputCreate.fromBuffer($core.List<$core.int> data,
          [$pb.ExtensionRegistry registry = $pb.ExtensionRegistry.EMPTY]) =>
      create()..mergeFromBuffer(data, registry);
  factory JobOutputCreate.fromJson($core.String json,
          [$pb.ExtensionRegistry registry = $pb.ExtensionRegistry.EMPTY]) =>
      create()..mergeFromJson(json, registry);

  static final $pb.BuilderInfo _i = $pb.BuilderInfo(
      _omitMessageNames ? '' : 'JobOutputCreate',
      package:
          const $pb.PackageName(_omitMessageNames ? '' : 'stateaction.capture'),
      createEmptyInstance: create)
    ..aOS(1, _omitFieldNames ? '' : 'slot')
    ..aOS(2, _omitFieldNames ? '' : 'role')
    ..a<$fixnum.Int64>(
        3, _omitFieldNames ? '' : 'sizeBytes', $pb.PbFieldType.OU6,
        defaultOrMaker: $fixnum.Int64.ZERO)
    ..aOS(4, _omitFieldNames ? '' : 'sha256')
    ..hasRequiredFields = false;

  @$core.Deprecated('See https://github.com/google/protobuf.dart/issues/998.')
  JobOutputCreate clone() => deepCopy();
  @$core.Deprecated('See https://github.com/google/protobuf.dart/issues/998.')
  JobOutputCreate copyWith(void Function(JobOutputCreate) updates) =>
      super.copyWith((message) => updates(message as JobOutputCreate))
          as JobOutputCreate;

  @$core.override
  $pb.BuilderInfo get info_ => _i;

  @$core.pragma('dart2js:noInline')
  static JobOutputCreate create() => JobOutputCreate._();
  @$core.override
  JobOutputCreate createEmptyInstance() => create();
  @$core.pragma('dart2js:noInline')
  static JobOutputCreate getDefault() => _defaultInstance ??=
      $pb.GeneratedMessage.$_defaultFor<JobOutputCreate>(create);
  static JobOutputCreate? _defaultInstance;

  @$pb.TagNumber(1)
  $core.String get slot => $_getSZ(0);
  @$pb.TagNumber(1)
  set slot($core.String value) => $_setString(0, value);
  @$pb.TagNumber(1)
  $core.bool hasSlot() => $_has(0);
  @$pb.TagNumber(1)
  void clearSlot() => $_clearField(1);

  @$pb.TagNumber(2)
  $core.String get role => $_getSZ(1);
  @$pb.TagNumber(2)
  set role($core.String value) => $_setString(1, value);
  @$pb.TagNumber(2)
  $core.bool hasRole() => $_has(1);
  @$pb.TagNumber(2)
  void clearRole() => $_clearField(2);

  @$pb.TagNumber(3)
  $fixnum.Int64 get sizeBytes => $_getI64(2);
  @$pb.TagNumber(3)
  set sizeBytes($fixnum.Int64 value) => $_setInt64(2, value);
  @$pb.TagNumber(3)
  $core.bool hasSizeBytes() => $_has(2);
  @$pb.TagNumber(3)
  void clearSizeBytes() => $_clearField(3);

  @$pb.TagNumber(4)
  $core.String get sha256 => $_getSZ(3);
  @$pb.TagNumber(4)
  set sha256($core.String value) => $_setString(3, value);
  @$pb.TagNumber(4)
  $core.bool hasSha256() => $_has(3);
  @$pb.TagNumber(4)
  void clearSha256() => $_clearField(4);
}

class UploadTransition extends $pb.GeneratedMessage {
  factory UploadTransition({
    $core.int? expectedTransportEpoch,
  }) {
    final result = create();
    if (expectedTransportEpoch != null)
      result.expectedTransportEpoch = expectedTransportEpoch;
    return result;
  }

  UploadTransition._();

  factory UploadTransition.fromBuffer($core.List<$core.int> data,
          [$pb.ExtensionRegistry registry = $pb.ExtensionRegistry.EMPTY]) =>
      create()..mergeFromBuffer(data, registry);
  factory UploadTransition.fromJson($core.String json,
          [$pb.ExtensionRegistry registry = $pb.ExtensionRegistry.EMPTY]) =>
      create()..mergeFromJson(json, registry);

  static final $pb.BuilderInfo _i = $pb.BuilderInfo(
      _omitMessageNames ? '' : 'UploadTransition',
      package:
          const $pb.PackageName(_omitMessageNames ? '' : 'stateaction.capture'),
      createEmptyInstance: create)
    ..aI(1, _omitFieldNames ? '' : 'expectedTransportEpoch',
        fieldType: $pb.PbFieldType.OU3)
    ..hasRequiredFields = false;

  @$core.Deprecated('See https://github.com/google/protobuf.dart/issues/998.')
  UploadTransition clone() => deepCopy();
  @$core.Deprecated('See https://github.com/google/protobuf.dart/issues/998.')
  UploadTransition copyWith(void Function(UploadTransition) updates) =>
      super.copyWith((message) => updates(message as UploadTransition))
          as UploadTransition;

  @$core.override
  $pb.BuilderInfo get info_ => _i;

  @$core.pragma('dart2js:noInline')
  static UploadTransition create() => UploadTransition._();
  @$core.override
  UploadTransition createEmptyInstance() => create();
  @$core.pragma('dart2js:noInline')
  static UploadTransition getDefault() => _defaultInstance ??=
      $pb.GeneratedMessage.$_defaultFor<UploadTransition>(create);
  static UploadTransition? _defaultInstance;

  @$pb.TagNumber(1)
  $core.int get expectedTransportEpoch => $_getIZ(0);
  @$pb.TagNumber(1)
  set expectedTransportEpoch($core.int value) => $_setUnsignedInt32(0, value);
  @$pb.TagNumber(1)
  $core.bool hasExpectedTransportEpoch() => $_has(0);
  @$pb.TagNumber(1)
  void clearExpectedTransportEpoch() => $_clearField(1);
}

class UploadPlan extends $pb.GeneratedMessage {
  factory UploadPlan({
    $core.String? fileId,
    $core.String? recordingId,
    $core.String? role,
    $fixnum.Int64? sizeBytes,
    $core.String? sha256,
    $core.int? transportEpoch,
    $fixnum.Int64? partSizeBytes,
    $core.int? partCount,
    $core.String? state,
    $core.String? transportExpiresAt,
  }) {
    final result = create();
    if (fileId != null) result.fileId = fileId;
    if (recordingId != null) result.recordingId = recordingId;
    if (role != null) result.role = role;
    if (sizeBytes != null) result.sizeBytes = sizeBytes;
    if (sha256 != null) result.sha256 = sha256;
    if (transportEpoch != null) result.transportEpoch = transportEpoch;
    if (partSizeBytes != null) result.partSizeBytes = partSizeBytes;
    if (partCount != null) result.partCount = partCount;
    if (state != null) result.state = state;
    if (transportExpiresAt != null)
      result.transportExpiresAt = transportExpiresAt;
    return result;
  }

  UploadPlan._();

  factory UploadPlan.fromBuffer($core.List<$core.int> data,
          [$pb.ExtensionRegistry registry = $pb.ExtensionRegistry.EMPTY]) =>
      create()..mergeFromBuffer(data, registry);
  factory UploadPlan.fromJson($core.String json,
          [$pb.ExtensionRegistry registry = $pb.ExtensionRegistry.EMPTY]) =>
      create()..mergeFromJson(json, registry);

  static final $pb.BuilderInfo _i = $pb.BuilderInfo(
      _omitMessageNames ? '' : 'UploadPlan',
      package:
          const $pb.PackageName(_omitMessageNames ? '' : 'stateaction.capture'),
      createEmptyInstance: create)
    ..aOS(1, _omitFieldNames ? '' : 'fileId')
    ..aOS(2, _omitFieldNames ? '' : 'recordingId')
    ..aOS(3, _omitFieldNames ? '' : 'role')
    ..a<$fixnum.Int64>(
        4, _omitFieldNames ? '' : 'sizeBytes', $pb.PbFieldType.OU6,
        defaultOrMaker: $fixnum.Int64.ZERO)
    ..aOS(5, _omitFieldNames ? '' : 'sha256')
    ..aI(6, _omitFieldNames ? '' : 'transportEpoch',
        fieldType: $pb.PbFieldType.OU3)
    ..a<$fixnum.Int64>(
        7, _omitFieldNames ? '' : 'partSizeBytes', $pb.PbFieldType.OU6,
        defaultOrMaker: $fixnum.Int64.ZERO)
    ..aI(8, _omitFieldNames ? '' : 'partCount', fieldType: $pb.PbFieldType.OU3)
    ..aOS(9, _omitFieldNames ? '' : 'state')
    ..aOS(10, _omitFieldNames ? '' : 'transportExpiresAt')
    ..hasRequiredFields = false;

  @$core.Deprecated('See https://github.com/google/protobuf.dart/issues/998.')
  UploadPlan clone() => deepCopy();
  @$core.Deprecated('See https://github.com/google/protobuf.dart/issues/998.')
  UploadPlan copyWith(void Function(UploadPlan) updates) =>
      super.copyWith((message) => updates(message as UploadPlan)) as UploadPlan;

  @$core.override
  $pb.BuilderInfo get info_ => _i;

  @$core.pragma('dart2js:noInline')
  static UploadPlan create() => UploadPlan._();
  @$core.override
  UploadPlan createEmptyInstance() => create();
  @$core.pragma('dart2js:noInline')
  static UploadPlan getDefault() => _defaultInstance ??=
      $pb.GeneratedMessage.$_defaultFor<UploadPlan>(create);
  static UploadPlan? _defaultInstance;

  @$pb.TagNumber(1)
  $core.String get fileId => $_getSZ(0);
  @$pb.TagNumber(1)
  set fileId($core.String value) => $_setString(0, value);
  @$pb.TagNumber(1)
  $core.bool hasFileId() => $_has(0);
  @$pb.TagNumber(1)
  void clearFileId() => $_clearField(1);

  @$pb.TagNumber(2)
  $core.String get recordingId => $_getSZ(1);
  @$pb.TagNumber(2)
  set recordingId($core.String value) => $_setString(1, value);
  @$pb.TagNumber(2)
  $core.bool hasRecordingId() => $_has(1);
  @$pb.TagNumber(2)
  void clearRecordingId() => $_clearField(2);

  @$pb.TagNumber(3)
  $core.String get role => $_getSZ(2);
  @$pb.TagNumber(3)
  set role($core.String value) => $_setString(2, value);
  @$pb.TagNumber(3)
  $core.bool hasRole() => $_has(2);
  @$pb.TagNumber(3)
  void clearRole() => $_clearField(3);

  @$pb.TagNumber(4)
  $fixnum.Int64 get sizeBytes => $_getI64(3);
  @$pb.TagNumber(4)
  set sizeBytes($fixnum.Int64 value) => $_setInt64(3, value);
  @$pb.TagNumber(4)
  $core.bool hasSizeBytes() => $_has(3);
  @$pb.TagNumber(4)
  void clearSizeBytes() => $_clearField(4);

  @$pb.TagNumber(5)
  $core.String get sha256 => $_getSZ(4);
  @$pb.TagNumber(5)
  set sha256($core.String value) => $_setString(4, value);
  @$pb.TagNumber(5)
  $core.bool hasSha256() => $_has(4);
  @$pb.TagNumber(5)
  void clearSha256() => $_clearField(5);

  @$pb.TagNumber(6)
  $core.int get transportEpoch => $_getIZ(5);
  @$pb.TagNumber(6)
  set transportEpoch($core.int value) => $_setUnsignedInt32(5, value);
  @$pb.TagNumber(6)
  $core.bool hasTransportEpoch() => $_has(5);
  @$pb.TagNumber(6)
  void clearTransportEpoch() => $_clearField(6);

  @$pb.TagNumber(7)
  $fixnum.Int64 get partSizeBytes => $_getI64(6);
  @$pb.TagNumber(7)
  set partSizeBytes($fixnum.Int64 value) => $_setInt64(6, value);
  @$pb.TagNumber(7)
  $core.bool hasPartSizeBytes() => $_has(6);
  @$pb.TagNumber(7)
  void clearPartSizeBytes() => $_clearField(7);

  @$pb.TagNumber(8)
  $core.int get partCount => $_getIZ(7);
  @$pb.TagNumber(8)
  set partCount($core.int value) => $_setUnsignedInt32(7, value);
  @$pb.TagNumber(8)
  $core.bool hasPartCount() => $_has(7);
  @$pb.TagNumber(8)
  void clearPartCount() => $_clearField(8);

  @$pb.TagNumber(9)
  $core.String get state => $_getSZ(8);
  @$pb.TagNumber(9)
  set state($core.String value) => $_setString(8, value);
  @$pb.TagNumber(9)
  $core.bool hasState() => $_has(8);
  @$pb.TagNumber(9)
  void clearState() => $_clearField(9);

  @$pb.TagNumber(10)
  $core.String get transportExpiresAt => $_getSZ(9);
  @$pb.TagNumber(10)
  set transportExpiresAt($core.String value) => $_setString(9, value);
  @$pb.TagNumber(10)
  $core.bool hasTransportExpiresAt() => $_has(9);
  @$pb.TagNumber(10)
  void clearTransportExpiresAt() => $_clearField(10);
}

class PartsSign extends $pb.GeneratedMessage {
  factory PartsSign({
    $core.int? expectedTransportEpoch,
    $core.Iterable<$core.int>? partNumbers,
  }) {
    final result = create();
    if (expectedTransportEpoch != null)
      result.expectedTransportEpoch = expectedTransportEpoch;
    if (partNumbers != null) result.partNumbers.addAll(partNumbers);
    return result;
  }

  PartsSign._();

  factory PartsSign.fromBuffer($core.List<$core.int> data,
          [$pb.ExtensionRegistry registry = $pb.ExtensionRegistry.EMPTY]) =>
      create()..mergeFromBuffer(data, registry);
  factory PartsSign.fromJson($core.String json,
          [$pb.ExtensionRegistry registry = $pb.ExtensionRegistry.EMPTY]) =>
      create()..mergeFromJson(json, registry);

  static final $pb.BuilderInfo _i = $pb.BuilderInfo(
      _omitMessageNames ? '' : 'PartsSign',
      package:
          const $pb.PackageName(_omitMessageNames ? '' : 'stateaction.capture'),
      createEmptyInstance: create)
    ..aI(1, _omitFieldNames ? '' : 'expectedTransportEpoch',
        fieldType: $pb.PbFieldType.OU3)
    ..p<$core.int>(2, _omitFieldNames ? '' : 'partNumbers', $pb.PbFieldType.KU3)
    ..hasRequiredFields = false;

  @$core.Deprecated('See https://github.com/google/protobuf.dart/issues/998.')
  PartsSign clone() => deepCopy();
  @$core.Deprecated('See https://github.com/google/protobuf.dart/issues/998.')
  PartsSign copyWith(void Function(PartsSign) updates) =>
      super.copyWith((message) => updates(message as PartsSign)) as PartsSign;

  @$core.override
  $pb.BuilderInfo get info_ => _i;

  @$core.pragma('dart2js:noInline')
  static PartsSign create() => PartsSign._();
  @$core.override
  PartsSign createEmptyInstance() => create();
  @$core.pragma('dart2js:noInline')
  static PartsSign getDefault() =>
      _defaultInstance ??= $pb.GeneratedMessage.$_defaultFor<PartsSign>(create);
  static PartsSign? _defaultInstance;

  @$pb.TagNumber(1)
  $core.int get expectedTransportEpoch => $_getIZ(0);
  @$pb.TagNumber(1)
  set expectedTransportEpoch($core.int value) => $_setUnsignedInt32(0, value);
  @$pb.TagNumber(1)
  $core.bool hasExpectedTransportEpoch() => $_has(0);
  @$pb.TagNumber(1)
  void clearExpectedTransportEpoch() => $_clearField(1);

  @$pb.TagNumber(2)
  $pb.PbList<$core.int> get partNumbers => $_getList(1);
}

class SignedPart extends $pb.GeneratedMessage {
  factory SignedPart({
    $core.int? partNumber,
    $core.String? method,
    $core.String? url,
    $core.Iterable<$core.MapEntry<$core.String, $core.String>>? headers,
    $fixnum.Int64? offsetBytes,
    $fixnum.Int64? lengthBytes,
    $core.String? expiresAt,
  }) {
    final result = create();
    if (partNumber != null) result.partNumber = partNumber;
    if (method != null) result.method = method;
    if (url != null) result.url = url;
    if (headers != null) result.headers.addEntries(headers);
    if (offsetBytes != null) result.offsetBytes = offsetBytes;
    if (lengthBytes != null) result.lengthBytes = lengthBytes;
    if (expiresAt != null) result.expiresAt = expiresAt;
    return result;
  }

  SignedPart._();

  factory SignedPart.fromBuffer($core.List<$core.int> data,
          [$pb.ExtensionRegistry registry = $pb.ExtensionRegistry.EMPTY]) =>
      create()..mergeFromBuffer(data, registry);
  factory SignedPart.fromJson($core.String json,
          [$pb.ExtensionRegistry registry = $pb.ExtensionRegistry.EMPTY]) =>
      create()..mergeFromJson(json, registry);

  static final $pb.BuilderInfo _i = $pb.BuilderInfo(
      _omitMessageNames ? '' : 'SignedPart',
      package:
          const $pb.PackageName(_omitMessageNames ? '' : 'stateaction.capture'),
      createEmptyInstance: create)
    ..aI(1, _omitFieldNames ? '' : 'partNumber', fieldType: $pb.PbFieldType.OU3)
    ..aOS(2, _omitFieldNames ? '' : 'method')
    ..aOS(3, _omitFieldNames ? '' : 'url')
    ..m<$core.String, $core.String>(4, _omitFieldNames ? '' : 'headers',
        entryClassName: 'SignedPart.HeadersEntry',
        keyFieldType: $pb.PbFieldType.OS,
        valueFieldType: $pb.PbFieldType.OS,
        packageName: const $pb.PackageName('stateaction.capture'))
    ..a<$fixnum.Int64>(
        5, _omitFieldNames ? '' : 'offsetBytes', $pb.PbFieldType.OU6,
        defaultOrMaker: $fixnum.Int64.ZERO)
    ..a<$fixnum.Int64>(
        6, _omitFieldNames ? '' : 'lengthBytes', $pb.PbFieldType.OU6,
        defaultOrMaker: $fixnum.Int64.ZERO)
    ..aOS(7, _omitFieldNames ? '' : 'expiresAt')
    ..hasRequiredFields = false;

  @$core.Deprecated('See https://github.com/google/protobuf.dart/issues/998.')
  SignedPart clone() => deepCopy();
  @$core.Deprecated('See https://github.com/google/protobuf.dart/issues/998.')
  SignedPart copyWith(void Function(SignedPart) updates) =>
      super.copyWith((message) => updates(message as SignedPart)) as SignedPart;

  @$core.override
  $pb.BuilderInfo get info_ => _i;

  @$core.pragma('dart2js:noInline')
  static SignedPart create() => SignedPart._();
  @$core.override
  SignedPart createEmptyInstance() => create();
  @$core.pragma('dart2js:noInline')
  static SignedPart getDefault() => _defaultInstance ??=
      $pb.GeneratedMessage.$_defaultFor<SignedPart>(create);
  static SignedPart? _defaultInstance;

  @$pb.TagNumber(1)
  $core.int get partNumber => $_getIZ(0);
  @$pb.TagNumber(1)
  set partNumber($core.int value) => $_setUnsignedInt32(0, value);
  @$pb.TagNumber(1)
  $core.bool hasPartNumber() => $_has(0);
  @$pb.TagNumber(1)
  void clearPartNumber() => $_clearField(1);

  @$pb.TagNumber(2)
  $core.String get method => $_getSZ(1);
  @$pb.TagNumber(2)
  set method($core.String value) => $_setString(1, value);
  @$pb.TagNumber(2)
  $core.bool hasMethod() => $_has(1);
  @$pb.TagNumber(2)
  void clearMethod() => $_clearField(2);

  @$pb.TagNumber(3)
  $core.String get url => $_getSZ(2);
  @$pb.TagNumber(3)
  set url($core.String value) => $_setString(2, value);
  @$pb.TagNumber(3)
  $core.bool hasUrl() => $_has(2);
  @$pb.TagNumber(3)
  void clearUrl() => $_clearField(3);

  @$pb.TagNumber(4)
  $pb.PbMap<$core.String, $core.String> get headers => $_getMap(3);

  @$pb.TagNumber(5)
  $fixnum.Int64 get offsetBytes => $_getI64(4);
  @$pb.TagNumber(5)
  set offsetBytes($fixnum.Int64 value) => $_setInt64(4, value);
  @$pb.TagNumber(5)
  $core.bool hasOffsetBytes() => $_has(4);
  @$pb.TagNumber(5)
  void clearOffsetBytes() => $_clearField(5);

  @$pb.TagNumber(6)
  $fixnum.Int64 get lengthBytes => $_getI64(5);
  @$pb.TagNumber(6)
  set lengthBytes($fixnum.Int64 value) => $_setInt64(5, value);
  @$pb.TagNumber(6)
  $core.bool hasLengthBytes() => $_has(5);
  @$pb.TagNumber(6)
  void clearLengthBytes() => $_clearField(6);

  @$pb.TagNumber(7)
  $core.String get expiresAt => $_getSZ(6);
  @$pb.TagNumber(7)
  set expiresAt($core.String value) => $_setString(6, value);
  @$pb.TagNumber(7)
  $core.bool hasExpiresAt() => $_has(6);
  @$pb.TagNumber(7)
  void clearExpiresAt() => $_clearField(7);
}

class PartsSigned extends $pb.GeneratedMessage {
  factory PartsSigned({
    $core.int? transportEpoch,
    $core.Iterable<SignedPart>? parts,
  }) {
    final result = create();
    if (transportEpoch != null) result.transportEpoch = transportEpoch;
    if (parts != null) result.parts.addAll(parts);
    return result;
  }

  PartsSigned._();

  factory PartsSigned.fromBuffer($core.List<$core.int> data,
          [$pb.ExtensionRegistry registry = $pb.ExtensionRegistry.EMPTY]) =>
      create()..mergeFromBuffer(data, registry);
  factory PartsSigned.fromJson($core.String json,
          [$pb.ExtensionRegistry registry = $pb.ExtensionRegistry.EMPTY]) =>
      create()..mergeFromJson(json, registry);

  static final $pb.BuilderInfo _i = $pb.BuilderInfo(
      _omitMessageNames ? '' : 'PartsSigned',
      package:
          const $pb.PackageName(_omitMessageNames ? '' : 'stateaction.capture'),
      createEmptyInstance: create)
    ..aI(1, _omitFieldNames ? '' : 'transportEpoch',
        fieldType: $pb.PbFieldType.OU3)
    ..pPM<SignedPart>(2, _omitFieldNames ? '' : 'parts',
        subBuilder: SignedPart.create)
    ..hasRequiredFields = false;

  @$core.Deprecated('See https://github.com/google/protobuf.dart/issues/998.')
  PartsSigned clone() => deepCopy();
  @$core.Deprecated('See https://github.com/google/protobuf.dart/issues/998.')
  PartsSigned copyWith(void Function(PartsSigned) updates) =>
      super.copyWith((message) => updates(message as PartsSigned))
          as PartsSigned;

  @$core.override
  $pb.BuilderInfo get info_ => _i;

  @$core.pragma('dart2js:noInline')
  static PartsSigned create() => PartsSigned._();
  @$core.override
  PartsSigned createEmptyInstance() => create();
  @$core.pragma('dart2js:noInline')
  static PartsSigned getDefault() => _defaultInstance ??=
      $pb.GeneratedMessage.$_defaultFor<PartsSigned>(create);
  static PartsSigned? _defaultInstance;

  @$pb.TagNumber(1)
  $core.int get transportEpoch => $_getIZ(0);
  @$pb.TagNumber(1)
  set transportEpoch($core.int value) => $_setUnsignedInt32(0, value);
  @$pb.TagNumber(1)
  $core.bool hasTransportEpoch() => $_has(0);
  @$pb.TagNumber(1)
  void clearTransportEpoch() => $_clearField(1);

  @$pb.TagNumber(2)
  $pb.PbList<SignedPart> get parts => $_getList(1);
}

class PartReceipt extends $pb.GeneratedMessage {
  factory PartReceipt({
    $core.int? partNumber,
    $core.String? etag,
    $fixnum.Int64? sizeBytes,
  }) {
    final result = create();
    if (partNumber != null) result.partNumber = partNumber;
    if (etag != null) result.etag = etag;
    if (sizeBytes != null) result.sizeBytes = sizeBytes;
    return result;
  }

  PartReceipt._();

  factory PartReceipt.fromBuffer($core.List<$core.int> data,
          [$pb.ExtensionRegistry registry = $pb.ExtensionRegistry.EMPTY]) =>
      create()..mergeFromBuffer(data, registry);
  factory PartReceipt.fromJson($core.String json,
          [$pb.ExtensionRegistry registry = $pb.ExtensionRegistry.EMPTY]) =>
      create()..mergeFromJson(json, registry);

  static final $pb.BuilderInfo _i = $pb.BuilderInfo(
      _omitMessageNames ? '' : 'PartReceipt',
      package:
          const $pb.PackageName(_omitMessageNames ? '' : 'stateaction.capture'),
      createEmptyInstance: create)
    ..aI(1, _omitFieldNames ? '' : 'partNumber', fieldType: $pb.PbFieldType.OU3)
    ..aOS(2, _omitFieldNames ? '' : 'etag')
    ..a<$fixnum.Int64>(
        3, _omitFieldNames ? '' : 'sizeBytes', $pb.PbFieldType.OU6,
        defaultOrMaker: $fixnum.Int64.ZERO)
    ..hasRequiredFields = false;

  @$core.Deprecated('See https://github.com/google/protobuf.dart/issues/998.')
  PartReceipt clone() => deepCopy();
  @$core.Deprecated('See https://github.com/google/protobuf.dart/issues/998.')
  PartReceipt copyWith(void Function(PartReceipt) updates) =>
      super.copyWith((message) => updates(message as PartReceipt))
          as PartReceipt;

  @$core.override
  $pb.BuilderInfo get info_ => _i;

  @$core.pragma('dart2js:noInline')
  static PartReceipt create() => PartReceipt._();
  @$core.override
  PartReceipt createEmptyInstance() => create();
  @$core.pragma('dart2js:noInline')
  static PartReceipt getDefault() => _defaultInstance ??=
      $pb.GeneratedMessage.$_defaultFor<PartReceipt>(create);
  static PartReceipt? _defaultInstance;

  @$pb.TagNumber(1)
  $core.int get partNumber => $_getIZ(0);
  @$pb.TagNumber(1)
  set partNumber($core.int value) => $_setUnsignedInt32(0, value);
  @$pb.TagNumber(1)
  $core.bool hasPartNumber() => $_has(0);
  @$pb.TagNumber(1)
  void clearPartNumber() => $_clearField(1);

  @$pb.TagNumber(2)
  $core.String get etag => $_getSZ(1);
  @$pb.TagNumber(2)
  set etag($core.String value) => $_setString(1, value);
  @$pb.TagNumber(2)
  $core.bool hasEtag() => $_has(1);
  @$pb.TagNumber(2)
  void clearEtag() => $_clearField(2);

  @$pb.TagNumber(3)
  $fixnum.Int64 get sizeBytes => $_getI64(2);
  @$pb.TagNumber(3)
  set sizeBytes($fixnum.Int64 value) => $_setInt64(2, value);
  @$pb.TagNumber(3)
  $core.bool hasSizeBytes() => $_has(2);
  @$pb.TagNumber(3)
  void clearSizeBytes() => $_clearField(3);
}

class PartsReceipts extends $pb.GeneratedMessage {
  factory PartsReceipts({
    $core.int? expectedTransportEpoch,
    $core.Iterable<PartReceipt>? receipts,
  }) {
    final result = create();
    if (expectedTransportEpoch != null)
      result.expectedTransportEpoch = expectedTransportEpoch;
    if (receipts != null) result.receipts.addAll(receipts);
    return result;
  }

  PartsReceipts._();

  factory PartsReceipts.fromBuffer($core.List<$core.int> data,
          [$pb.ExtensionRegistry registry = $pb.ExtensionRegistry.EMPTY]) =>
      create()..mergeFromBuffer(data, registry);
  factory PartsReceipts.fromJson($core.String json,
          [$pb.ExtensionRegistry registry = $pb.ExtensionRegistry.EMPTY]) =>
      create()..mergeFromJson(json, registry);

  static final $pb.BuilderInfo _i = $pb.BuilderInfo(
      _omitMessageNames ? '' : 'PartsReceipts',
      package:
          const $pb.PackageName(_omitMessageNames ? '' : 'stateaction.capture'),
      createEmptyInstance: create)
    ..aI(1, _omitFieldNames ? '' : 'expectedTransportEpoch',
        fieldType: $pb.PbFieldType.OU3)
    ..pPM<PartReceipt>(2, _omitFieldNames ? '' : 'receipts',
        subBuilder: PartReceipt.create)
    ..hasRequiredFields = false;

  @$core.Deprecated('See https://github.com/google/protobuf.dart/issues/998.')
  PartsReceipts clone() => deepCopy();
  @$core.Deprecated('See https://github.com/google/protobuf.dart/issues/998.')
  PartsReceipts copyWith(void Function(PartsReceipts) updates) =>
      super.copyWith((message) => updates(message as PartsReceipts))
          as PartsReceipts;

  @$core.override
  $pb.BuilderInfo get info_ => _i;

  @$core.pragma('dart2js:noInline')
  static PartsReceipts create() => PartsReceipts._();
  @$core.override
  PartsReceipts createEmptyInstance() => create();
  @$core.pragma('dart2js:noInline')
  static PartsReceipts getDefault() => _defaultInstance ??=
      $pb.GeneratedMessage.$_defaultFor<PartsReceipts>(create);
  static PartsReceipts? _defaultInstance;

  @$pb.TagNumber(1)
  $core.int get expectedTransportEpoch => $_getIZ(0);
  @$pb.TagNumber(1)
  set expectedTransportEpoch($core.int value) => $_setUnsignedInt32(0, value);
  @$pb.TagNumber(1)
  $core.bool hasExpectedTransportEpoch() => $_has(0);
  @$pb.TagNumber(1)
  void clearExpectedTransportEpoch() => $_clearField(1);

  @$pb.TagNumber(2)
  $pb.PbList<PartReceipt> get receipts => $_getList(1);
}

class ReceiptsResult extends $pb.GeneratedMessage {
  factory ReceiptsResult({
    $core.int? transportEpoch,
    $core.Iterable<$core.int>? journaled,
    $core.Iterable<$core.int>? alreadyJournaled,
  }) {
    final result = create();
    if (transportEpoch != null) result.transportEpoch = transportEpoch;
    if (journaled != null) result.journaled.addAll(journaled);
    if (alreadyJournaled != null)
      result.alreadyJournaled.addAll(alreadyJournaled);
    return result;
  }

  ReceiptsResult._();

  factory ReceiptsResult.fromBuffer($core.List<$core.int> data,
          [$pb.ExtensionRegistry registry = $pb.ExtensionRegistry.EMPTY]) =>
      create()..mergeFromBuffer(data, registry);
  factory ReceiptsResult.fromJson($core.String json,
          [$pb.ExtensionRegistry registry = $pb.ExtensionRegistry.EMPTY]) =>
      create()..mergeFromJson(json, registry);

  static final $pb.BuilderInfo _i = $pb.BuilderInfo(
      _omitMessageNames ? '' : 'ReceiptsResult',
      package:
          const $pb.PackageName(_omitMessageNames ? '' : 'stateaction.capture'),
      createEmptyInstance: create)
    ..aI(1, _omitFieldNames ? '' : 'transportEpoch',
        fieldType: $pb.PbFieldType.OU3)
    ..p<$core.int>(2, _omitFieldNames ? '' : 'journaled', $pb.PbFieldType.KU3)
    ..p<$core.int>(
        3, _omitFieldNames ? '' : 'alreadyJournaled', $pb.PbFieldType.KU3)
    ..hasRequiredFields = false;

  @$core.Deprecated('See https://github.com/google/protobuf.dart/issues/998.')
  ReceiptsResult clone() => deepCopy();
  @$core.Deprecated('See https://github.com/google/protobuf.dart/issues/998.')
  ReceiptsResult copyWith(void Function(ReceiptsResult) updates) =>
      super.copyWith((message) => updates(message as ReceiptsResult))
          as ReceiptsResult;

  @$core.override
  $pb.BuilderInfo get info_ => _i;

  @$core.pragma('dart2js:noInline')
  static ReceiptsResult create() => ReceiptsResult._();
  @$core.override
  ReceiptsResult createEmptyInstance() => create();
  @$core.pragma('dart2js:noInline')
  static ReceiptsResult getDefault() => _defaultInstance ??=
      $pb.GeneratedMessage.$_defaultFor<ReceiptsResult>(create);
  static ReceiptsResult? _defaultInstance;

  @$pb.TagNumber(1)
  $core.int get transportEpoch => $_getIZ(0);
  @$pb.TagNumber(1)
  set transportEpoch($core.int value) => $_setUnsignedInt32(0, value);
  @$pb.TagNumber(1)
  $core.bool hasTransportEpoch() => $_has(0);
  @$pb.TagNumber(1)
  void clearTransportEpoch() => $_clearField(1);

  @$pb.TagNumber(2)
  $pb.PbList<$core.int> get journaled => $_getList(1);

  @$pb.TagNumber(3)
  $pb.PbList<$core.int> get alreadyJournaled => $_getList(2);
}

enum UploadSuccess_Data { plan, signed, receipts, notSet }

class UploadSuccess extends $pb.GeneratedMessage {
  factory UploadSuccess({
    $core.String? requestId,
    UploadPlan? plan,
    PartsSigned? signed,
    ReceiptsResult? receipts,
  }) {
    final result = create();
    if (requestId != null) result.requestId = requestId;
    if (plan != null) result.plan = plan;
    if (signed != null) result.signed = signed;
    if (receipts != null) result.receipts = receipts;
    return result;
  }

  UploadSuccess._();

  factory UploadSuccess.fromBuffer($core.List<$core.int> data,
          [$pb.ExtensionRegistry registry = $pb.ExtensionRegistry.EMPTY]) =>
      create()..mergeFromBuffer(data, registry);
  factory UploadSuccess.fromJson($core.String json,
          [$pb.ExtensionRegistry registry = $pb.ExtensionRegistry.EMPTY]) =>
      create()..mergeFromJson(json, registry);

  static const $core.Map<$core.int, UploadSuccess_Data>
      _UploadSuccess_DataByTag = {
    2: UploadSuccess_Data.plan,
    3: UploadSuccess_Data.signed,
    4: UploadSuccess_Data.receipts,
    0: UploadSuccess_Data.notSet
  };
  static final $pb.BuilderInfo _i = $pb.BuilderInfo(
      _omitMessageNames ? '' : 'UploadSuccess',
      package:
          const $pb.PackageName(_omitMessageNames ? '' : 'stateaction.capture'),
      createEmptyInstance: create)
    ..oo(0, [2, 3, 4])
    ..aOS(1, _omitFieldNames ? '' : 'requestId')
    ..aOM<UploadPlan>(2, _omitFieldNames ? '' : 'plan',
        subBuilder: UploadPlan.create)
    ..aOM<PartsSigned>(3, _omitFieldNames ? '' : 'signed',
        subBuilder: PartsSigned.create)
    ..aOM<ReceiptsResult>(4, _omitFieldNames ? '' : 'receipts',
        subBuilder: ReceiptsResult.create)
    ..hasRequiredFields = false;

  @$core.Deprecated('See https://github.com/google/protobuf.dart/issues/998.')
  UploadSuccess clone() => deepCopy();
  @$core.Deprecated('See https://github.com/google/protobuf.dart/issues/998.')
  UploadSuccess copyWith(void Function(UploadSuccess) updates) =>
      super.copyWith((message) => updates(message as UploadSuccess))
          as UploadSuccess;

  @$core.override
  $pb.BuilderInfo get info_ => _i;

  @$core.pragma('dart2js:noInline')
  static UploadSuccess create() => UploadSuccess._();
  @$core.override
  UploadSuccess createEmptyInstance() => create();
  @$core.pragma('dart2js:noInline')
  static UploadSuccess getDefault() => _defaultInstance ??=
      $pb.GeneratedMessage.$_defaultFor<UploadSuccess>(create);
  static UploadSuccess? _defaultInstance;

  @$pb.TagNumber(2)
  @$pb.TagNumber(3)
  @$pb.TagNumber(4)
  UploadSuccess_Data whichData() => _UploadSuccess_DataByTag[$_whichOneof(0)]!;
  @$pb.TagNumber(2)
  @$pb.TagNumber(3)
  @$pb.TagNumber(4)
  void clearData() => $_clearField($_whichOneof(0));

  @$pb.TagNumber(1)
  $core.String get requestId => $_getSZ(0);
  @$pb.TagNumber(1)
  set requestId($core.String value) => $_setString(0, value);
  @$pb.TagNumber(1)
  $core.bool hasRequestId() => $_has(0);
  @$pb.TagNumber(1)
  void clearRequestId() => $_clearField(1);

  @$pb.TagNumber(2)
  UploadPlan get plan => $_getN(1);
  @$pb.TagNumber(2)
  set plan(UploadPlan value) => $_setField(2, value);
  @$pb.TagNumber(2)
  $core.bool hasPlan() => $_has(1);
  @$pb.TagNumber(2)
  void clearPlan() => $_clearField(2);
  @$pb.TagNumber(2)
  UploadPlan ensurePlan() => $_ensure(1);

  @$pb.TagNumber(3)
  PartsSigned get signed => $_getN(2);
  @$pb.TagNumber(3)
  set signed(PartsSigned value) => $_setField(3, value);
  @$pb.TagNumber(3)
  $core.bool hasSigned() => $_has(2);
  @$pb.TagNumber(3)
  void clearSigned() => $_clearField(3);
  @$pb.TagNumber(3)
  PartsSigned ensureSigned() => $_ensure(2);

  @$pb.TagNumber(4)
  ReceiptsResult get receipts => $_getN(3);
  @$pb.TagNumber(4)
  set receipts(ReceiptsResult value) => $_setField(4, value);
  @$pb.TagNumber(4)
  $core.bool hasReceipts() => $_has(3);
  @$pb.TagNumber(4)
  void clearReceipts() => $_clearField(4);
  @$pb.TagNumber(4)
  ReceiptsResult ensureReceipts() => $_ensure(3);
}

const $core.bool _omitFieldNames =
    $core.bool.fromEnvironment('protobuf.omit_field_names');
const $core.bool _omitMessageNames =
    $core.bool.fromEnvironment('protobuf.omit_message_names');
