// This is a generated file - do not edit.
//
// Generated from source.proto.

// @dart = 3.3

// ignore_for_file: annotate_overrides, camel_case_types, comment_references
// ignore_for_file: constant_identifier_names
// ignore_for_file: curly_braces_in_flow_control_structures
// ignore_for_file: deprecated_member_use_from_same_package, library_prefixes
// ignore_for_file: non_constant_identifier_names, prefer_relative_imports

import 'dart:core' as $core;

import 'package:fixnum/fixnum.dart' as $fixnum;
import 'package:protobuf/protobuf.dart' as $pb;

import 'recording.pb.dart' as $0;

export 'package:protobuf/protobuf.dart' show GeneratedMessageGenericExtensions;

class CaptureChannel extends $pb.GeneratedMessage {
  factory CaptureChannel({
    $core.String? topic,
    $core.String? messageEncoding,
    $core.String? schemaName,
    $core.String? clockDomain,
    $fixnum.Int64? messageCount,
  }) {
    final result = create();
    if (topic != null) result.topic = topic;
    if (messageEncoding != null) result.messageEncoding = messageEncoding;
    if (schemaName != null) result.schemaName = schemaName;
    if (clockDomain != null) result.clockDomain = clockDomain;
    if (messageCount != null) result.messageCount = messageCount;
    return result;
  }

  CaptureChannel._();

  factory CaptureChannel.fromBuffer($core.List<$core.int> data,
          [$pb.ExtensionRegistry registry = $pb.ExtensionRegistry.EMPTY]) =>
      create()..mergeFromBuffer(data, registry);
  factory CaptureChannel.fromJson($core.String json,
          [$pb.ExtensionRegistry registry = $pb.ExtensionRegistry.EMPTY]) =>
      create()..mergeFromJson(json, registry);

  static final $pb.BuilderInfo _i = $pb.BuilderInfo(
      _omitMessageNames ? '' : 'CaptureChannel',
      package:
          const $pb.PackageName(_omitMessageNames ? '' : 'stateaction.capture'),
      createEmptyInstance: create)
    ..aOS(1, _omitFieldNames ? '' : 'topic')
    ..aOS(2, _omitFieldNames ? '' : 'messageEncoding')
    ..aOS(3, _omitFieldNames ? '' : 'schemaName')
    ..aOS(4, _omitFieldNames ? '' : 'clockDomain')
    ..a<$fixnum.Int64>(
        5, _omitFieldNames ? '' : 'messageCount', $pb.PbFieldType.OU6,
        defaultOrMaker: $fixnum.Int64.ZERO)
    ..hasRequiredFields = false;

  @$core.Deprecated('See https://github.com/google/protobuf.dart/issues/998.')
  CaptureChannel clone() => deepCopy();
  @$core.Deprecated('See https://github.com/google/protobuf.dart/issues/998.')
  CaptureChannel copyWith(void Function(CaptureChannel) updates) =>
      super.copyWith((message) => updates(message as CaptureChannel))
          as CaptureChannel;

  @$core.override
  $pb.BuilderInfo get info_ => _i;

  @$core.pragma('dart2js:noInline')
  static CaptureChannel create() => CaptureChannel._();
  @$core.override
  CaptureChannel createEmptyInstance() => create();
  @$core.pragma('dart2js:noInline')
  static CaptureChannel getDefault() => _defaultInstance ??=
      $pb.GeneratedMessage.$_defaultFor<CaptureChannel>(create);
  static CaptureChannel? _defaultInstance;

  @$pb.TagNumber(1)
  $core.String get topic => $_getSZ(0);
  @$pb.TagNumber(1)
  set topic($core.String value) => $_setString(0, value);
  @$pb.TagNumber(1)
  $core.bool hasTopic() => $_has(0);
  @$pb.TagNumber(1)
  void clearTopic() => $_clearField(1);

  @$pb.TagNumber(2)
  $core.String get messageEncoding => $_getSZ(1);
  @$pb.TagNumber(2)
  set messageEncoding($core.String value) => $_setString(1, value);
  @$pb.TagNumber(2)
  $core.bool hasMessageEncoding() => $_has(1);
  @$pb.TagNumber(2)
  void clearMessageEncoding() => $_clearField(2);

  @$pb.TagNumber(3)
  $core.String get schemaName => $_getSZ(2);
  @$pb.TagNumber(3)
  set schemaName($core.String value) => $_setString(2, value);
  @$pb.TagNumber(3)
  $core.bool hasSchemaName() => $_has(2);
  @$pb.TagNumber(3)
  void clearSchemaName() => $_clearField(3);

  @$pb.TagNumber(4)
  $core.String get clockDomain => $_getSZ(3);
  @$pb.TagNumber(4)
  set clockDomain($core.String value) => $_setString(3, value);
  @$pb.TagNumber(4)
  $core.bool hasClockDomain() => $_has(3);
  @$pb.TagNumber(4)
  void clearClockDomain() => $_clearField(4);

  @$pb.TagNumber(5)
  $fixnum.Int64 get messageCount => $_getI64(4);
  @$pb.TagNumber(5)
  set messageCount($fixnum.Int64 value) => $_setInt64(4, value);
  @$pb.TagNumber(5)
  $core.bool hasMessageCount() => $_has(4);
  @$pb.TagNumber(5)
  void clearMessageCount() => $_clearField(5);
}

class SourceCounts extends $pb.GeneratedMessage {
  factory SourceCounts({
    $fixnum.Int64? videoFrames,
    $fixnum.Int64? droppedVideoFrames,
    $fixnum.Int64? motionEvents,
  }) {
    final result = create();
    if (videoFrames != null) result.videoFrames = videoFrames;
    if (droppedVideoFrames != null)
      result.droppedVideoFrames = droppedVideoFrames;
    if (motionEvents != null) result.motionEvents = motionEvents;
    return result;
  }

  SourceCounts._();

  factory SourceCounts.fromBuffer($core.List<$core.int> data,
          [$pb.ExtensionRegistry registry = $pb.ExtensionRegistry.EMPTY]) =>
      create()..mergeFromBuffer(data, registry);
  factory SourceCounts.fromJson($core.String json,
          [$pb.ExtensionRegistry registry = $pb.ExtensionRegistry.EMPTY]) =>
      create()..mergeFromJson(json, registry);

  static final $pb.BuilderInfo _i = $pb.BuilderInfo(
      _omitMessageNames ? '' : 'SourceCounts',
      package:
          const $pb.PackageName(_omitMessageNames ? '' : 'stateaction.capture'),
      createEmptyInstance: create)
    ..a<$fixnum.Int64>(
        1, _omitFieldNames ? '' : 'videoFrames', $pb.PbFieldType.OU6,
        defaultOrMaker: $fixnum.Int64.ZERO)
    ..a<$fixnum.Int64>(
        2, _omitFieldNames ? '' : 'droppedVideoFrames', $pb.PbFieldType.OU6,
        defaultOrMaker: $fixnum.Int64.ZERO)
    ..a<$fixnum.Int64>(
        3, _omitFieldNames ? '' : 'motionEvents', $pb.PbFieldType.OU6,
        defaultOrMaker: $fixnum.Int64.ZERO)
    ..hasRequiredFields = false;

  @$core.Deprecated('See https://github.com/google/protobuf.dart/issues/998.')
  SourceCounts clone() => deepCopy();
  @$core.Deprecated('See https://github.com/google/protobuf.dart/issues/998.')
  SourceCounts copyWith(void Function(SourceCounts) updates) =>
      super.copyWith((message) => updates(message as SourceCounts))
          as SourceCounts;

  @$core.override
  $pb.BuilderInfo get info_ => _i;

  @$core.pragma('dart2js:noInline')
  static SourceCounts create() => SourceCounts._();
  @$core.override
  SourceCounts createEmptyInstance() => create();
  @$core.pragma('dart2js:noInline')
  static SourceCounts getDefault() => _defaultInstance ??=
      $pb.GeneratedMessage.$_defaultFor<SourceCounts>(create);
  static SourceCounts? _defaultInstance;

  @$pb.TagNumber(1)
  $fixnum.Int64 get videoFrames => $_getI64(0);
  @$pb.TagNumber(1)
  set videoFrames($fixnum.Int64 value) => $_setInt64(0, value);
  @$pb.TagNumber(1)
  $core.bool hasVideoFrames() => $_has(0);
  @$pb.TagNumber(1)
  void clearVideoFrames() => $_clearField(1);

  @$pb.TagNumber(2)
  $fixnum.Int64 get droppedVideoFrames => $_getI64(1);
  @$pb.TagNumber(2)
  set droppedVideoFrames($fixnum.Int64 value) => $_setInt64(1, value);
  @$pb.TagNumber(2)
  $core.bool hasDroppedVideoFrames() => $_has(1);
  @$pb.TagNumber(2)
  void clearDroppedVideoFrames() => $_clearField(2);

  @$pb.TagNumber(3)
  $fixnum.Int64 get motionEvents => $_getI64(2);
  @$pb.TagNumber(3)
  set motionEvents($fixnum.Int64 value) => $_setInt64(2, value);
  @$pb.TagNumber(3)
  $core.bool hasMotionEvents() => $_has(2);
  @$pb.TagNumber(3)
  void clearMotionEvents() => $_clearField(3);
}

class RecordingSource extends $pb.GeneratedMessage {
  factory RecordingSource({
    $core.String? kind,
    $core.String? clientRecordingId,
    $core.String? ownerUserId,
    $core.String? captureFormat,
    $core.String? rgbProfile,
    $core.String? captureConfigSha256,
    $core.String? closeStatus,
    $core.Iterable<$0.InventoryFile>? files,
    $core.Iterable<$core.String>? clockDomains,
    $core.Iterable<CaptureChannel>? channels,
    SourceCounts? counts,
    $core.String? collectionPermissionRef,
    $core.String? sourceVerification,
    $core.String? recordingId,
    $0.SimulationProvenance? simulation,
  }) {
    final result = create();
    if (kind != null) result.kind = kind;
    if (clientRecordingId != null) result.clientRecordingId = clientRecordingId;
    if (ownerUserId != null) result.ownerUserId = ownerUserId;
    if (captureFormat != null) result.captureFormat = captureFormat;
    if (rgbProfile != null) result.rgbProfile = rgbProfile;
    if (captureConfigSha256 != null)
      result.captureConfigSha256 = captureConfigSha256;
    if (closeStatus != null) result.closeStatus = closeStatus;
    if (files != null) result.files.addAll(files);
    if (clockDomains != null) result.clockDomains.addAll(clockDomains);
    if (channels != null) result.channels.addAll(channels);
    if (counts != null) result.counts = counts;
    if (collectionPermissionRef != null)
      result.collectionPermissionRef = collectionPermissionRef;
    if (sourceVerification != null)
      result.sourceVerification = sourceVerification;
    if (recordingId != null) result.recordingId = recordingId;
    if (simulation != null) result.simulation = simulation;
    return result;
  }

  RecordingSource._();

  factory RecordingSource.fromBuffer($core.List<$core.int> data,
          [$pb.ExtensionRegistry registry = $pb.ExtensionRegistry.EMPTY]) =>
      create()..mergeFromBuffer(data, registry);
  factory RecordingSource.fromJson($core.String json,
          [$pb.ExtensionRegistry registry = $pb.ExtensionRegistry.EMPTY]) =>
      create()..mergeFromJson(json, registry);

  static final $pb.BuilderInfo _i = $pb.BuilderInfo(
      _omitMessageNames ? '' : 'RecordingSource',
      package:
          const $pb.PackageName(_omitMessageNames ? '' : 'stateaction.capture'),
      createEmptyInstance: create)
    ..aOS(1, _omitFieldNames ? '' : 'kind')
    ..aOS(2, _omitFieldNames ? '' : 'clientRecordingId')
    ..aOS(3, _omitFieldNames ? '' : 'ownerUserId')
    ..aOS(4, _omitFieldNames ? '' : 'captureFormat')
    ..aOS(5, _omitFieldNames ? '' : 'rgbProfile')
    ..aOS(6, _omitFieldNames ? '' : 'captureConfigSha256')
    ..aOS(7, _omitFieldNames ? '' : 'closeStatus')
    ..pPM<$0.InventoryFile>(8, _omitFieldNames ? '' : 'files',
        subBuilder: $0.InventoryFile.create)
    ..pPS(9, _omitFieldNames ? '' : 'clockDomains')
    ..pPM<CaptureChannel>(10, _omitFieldNames ? '' : 'channels',
        subBuilder: CaptureChannel.create)
    ..aOM<SourceCounts>(11, _omitFieldNames ? '' : 'counts',
        subBuilder: SourceCounts.create)
    ..aOS(12, _omitFieldNames ? '' : 'collectionPermissionRef')
    ..aOS(13, _omitFieldNames ? '' : 'sourceVerification')
    ..aOS(14, _omitFieldNames ? '' : 'recordingId')
    ..aOM<$0.SimulationProvenance>(15, _omitFieldNames ? '' : 'simulation',
        subBuilder: $0.SimulationProvenance.create)
    ..hasRequiredFields = false;

  @$core.Deprecated('See https://github.com/google/protobuf.dart/issues/998.')
  RecordingSource clone() => deepCopy();
  @$core.Deprecated('See https://github.com/google/protobuf.dart/issues/998.')
  RecordingSource copyWith(void Function(RecordingSource) updates) =>
      super.copyWith((message) => updates(message as RecordingSource))
          as RecordingSource;

  @$core.override
  $pb.BuilderInfo get info_ => _i;

  @$core.pragma('dart2js:noInline')
  static RecordingSource create() => RecordingSource._();
  @$core.override
  RecordingSource createEmptyInstance() => create();
  @$core.pragma('dart2js:noInline')
  static RecordingSource getDefault() => _defaultInstance ??=
      $pb.GeneratedMessage.$_defaultFor<RecordingSource>(create);
  static RecordingSource? _defaultInstance;

  /// The stored manifest discriminator is stateaction.recording_source.
  @$pb.TagNumber(1)
  $core.String get kind => $_getSZ(0);
  @$pb.TagNumber(1)
  set kind($core.String value) => $_setString(0, value);
  @$pb.TagNumber(1)
  $core.bool hasKind() => $_has(0);
  @$pb.TagNumber(1)
  void clearKind() => $_clearField(1);

  @$pb.TagNumber(2)
  $core.String get clientRecordingId => $_getSZ(1);
  @$pb.TagNumber(2)
  set clientRecordingId($core.String value) => $_setString(1, value);
  @$pb.TagNumber(2)
  $core.bool hasClientRecordingId() => $_has(1);
  @$pb.TagNumber(2)
  void clearClientRecordingId() => $_clearField(2);

  @$pb.TagNumber(3)
  $core.String get ownerUserId => $_getSZ(2);
  @$pb.TagNumber(3)
  set ownerUserId($core.String value) => $_setString(2, value);
  @$pb.TagNumber(3)
  $core.bool hasOwnerUserId() => $_has(2);
  @$pb.TagNumber(3)
  void clearOwnerUserId() => $_clearField(3);

  @$pb.TagNumber(4)
  $core.String get captureFormat => $_getSZ(3);
  @$pb.TagNumber(4)
  set captureFormat($core.String value) => $_setString(3, value);
  @$pb.TagNumber(4)
  $core.bool hasCaptureFormat() => $_has(3);
  @$pb.TagNumber(4)
  void clearCaptureFormat() => $_clearField(4);

  @$pb.TagNumber(5)
  $core.String get rgbProfile => $_getSZ(4);
  @$pb.TagNumber(5)
  set rgbProfile($core.String value) => $_setString(4, value);
  @$pb.TagNumber(5)
  $core.bool hasRgbProfile() => $_has(4);
  @$pb.TagNumber(5)
  void clearRgbProfile() => $_clearField(5);

  @$pb.TagNumber(6)
  $core.String get captureConfigSha256 => $_getSZ(5);
  @$pb.TagNumber(6)
  set captureConfigSha256($core.String value) => $_setString(5, value);
  @$pb.TagNumber(6)
  $core.bool hasCaptureConfigSha256() => $_has(5);
  @$pb.TagNumber(6)
  void clearCaptureConfigSha256() => $_clearField(6);

  @$pb.TagNumber(7)
  $core.String get closeStatus => $_getSZ(6);
  @$pb.TagNumber(7)
  set closeStatus($core.String value) => $_setString(6, value);
  @$pb.TagNumber(7)
  $core.bool hasCloseStatus() => $_has(6);
  @$pb.TagNumber(7)
  void clearCloseStatus() => $_clearField(7);

  @$pb.TagNumber(8)
  $pb.PbList<$0.InventoryFile> get files => $_getList(7);

  @$pb.TagNumber(9)
  $pb.PbList<$core.String> get clockDomains => $_getList(8);

  @$pb.TagNumber(10)
  $pb.PbList<CaptureChannel> get channels => $_getList(9);

  @$pb.TagNumber(11)
  SourceCounts get counts => $_getN(10);
  @$pb.TagNumber(11)
  set counts(SourceCounts value) => $_setField(11, value);
  @$pb.TagNumber(11)
  $core.bool hasCounts() => $_has(10);
  @$pb.TagNumber(11)
  void clearCounts() => $_clearField(11);
  @$pb.TagNumber(11)
  SourceCounts ensureCounts() => $_ensure(10);

  @$pb.TagNumber(12)
  $core.String get collectionPermissionRef => $_getSZ(11);
  @$pb.TagNumber(12)
  set collectionPermissionRef($core.String value) => $_setString(11, value);
  @$pb.TagNumber(12)
  $core.bool hasCollectionPermissionRef() => $_has(11);
  @$pb.TagNumber(12)
  void clearCollectionPermissionRef() => $_clearField(12);

  @$pb.TagNumber(13)
  $core.String get sourceVerification => $_getSZ(12);
  @$pb.TagNumber(13)
  set sourceVerification($core.String value) => $_setString(12, value);
  @$pb.TagNumber(13)
  $core.bool hasSourceVerification() => $_has(12);
  @$pb.TagNumber(13)
  void clearSourceVerification() => $_clearField(13);

  @$pb.TagNumber(14)
  $core.String get recordingId => $_getSZ(13);
  @$pb.TagNumber(14)
  set recordingId($core.String value) => $_setString(13, value);
  @$pb.TagNumber(14)
  $core.bool hasRecordingId() => $_has(13);
  @$pb.TagNumber(14)
  void clearRecordingId() => $_clearField(14);

  @$pb.TagNumber(15)
  $0.SimulationProvenance get simulation => $_getN(14);
  @$pb.TagNumber(15)
  set simulation($0.SimulationProvenance value) => $_setField(15, value);
  @$pb.TagNumber(15)
  $core.bool hasSimulation() => $_has(14);
  @$pb.TagNumber(15)
  void clearSimulation() => $_clearField(15);
  @$pb.TagNumber(15)
  $0.SimulationProvenance ensureSimulation() => $_ensure(14);
}

const $core.bool _omitFieldNames =
    $core.bool.fromEnvironment('protobuf.omit_field_names');
const $core.bool _omitMessageNames =
    $core.bool.fromEnvironment('protobuf.omit_message_names');
