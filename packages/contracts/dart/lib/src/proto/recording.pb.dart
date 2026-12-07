// This is a generated file - do not edit.
//
// Generated from recording.proto.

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

class Device extends $pb.GeneratedMessage {
  factory Device({
    $core.String? model,
    $core.String? osVersion,
    $core.String? appVersion,
  }) {
    final result = create();
    if (model != null) result.model = model;
    if (osVersion != null) result.osVersion = osVersion;
    if (appVersion != null) result.appVersion = appVersion;
    return result;
  }

  Device._();

  factory Device.fromBuffer($core.List<$core.int> data,
          [$pb.ExtensionRegistry registry = $pb.ExtensionRegistry.EMPTY]) =>
      create()..mergeFromBuffer(data, registry);
  factory Device.fromJson($core.String json,
          [$pb.ExtensionRegistry registry = $pb.ExtensionRegistry.EMPTY]) =>
      create()..mergeFromJson(json, registry);

  static final $pb.BuilderInfo _i = $pb.BuilderInfo(
      _omitMessageNames ? '' : 'Device',
      package:
          const $pb.PackageName(_omitMessageNames ? '' : 'stateaction.capture'),
      createEmptyInstance: create)
    ..aOS(1, _omitFieldNames ? '' : 'model')
    ..aOS(2, _omitFieldNames ? '' : 'osVersion')
    ..aOS(3, _omitFieldNames ? '' : 'appVersion')
    ..hasRequiredFields = false;

  @$core.Deprecated('See https://github.com/google/protobuf.dart/issues/998.')
  Device clone() => deepCopy();
  @$core.Deprecated('See https://github.com/google/protobuf.dart/issues/998.')
  Device copyWith(void Function(Device) updates) =>
      super.copyWith((message) => updates(message as Device)) as Device;

  @$core.override
  $pb.BuilderInfo get info_ => _i;

  @$core.pragma('dart2js:noInline')
  static Device create() => Device._();
  @$core.override
  Device createEmptyInstance() => create();
  @$core.pragma('dart2js:noInline')
  static Device getDefault() =>
      _defaultInstance ??= $pb.GeneratedMessage.$_defaultFor<Device>(create);
  static Device? _defaultInstance;

  @$pb.TagNumber(1)
  $core.String get model => $_getSZ(0);
  @$pb.TagNumber(1)
  set model($core.String value) => $_setString(0, value);
  @$pb.TagNumber(1)
  $core.bool hasModel() => $_has(0);
  @$pb.TagNumber(1)
  void clearModel() => $_clearField(1);

  @$pb.TagNumber(2)
  $core.String get osVersion => $_getSZ(1);
  @$pb.TagNumber(2)
  set osVersion($core.String value) => $_setString(1, value);
  @$pb.TagNumber(2)
  $core.bool hasOsVersion() => $_has(1);
  @$pb.TagNumber(2)
  void clearOsVersion() => $_clearField(2);

  @$pb.TagNumber(3)
  $core.String get appVersion => $_getSZ(2);
  @$pb.TagNumber(3)
  set appVersion($core.String value) => $_setString(2, value);
  @$pb.TagNumber(3)
  $core.bool hasAppVersion() => $_has(2);
  @$pb.TagNumber(3)
  void clearAppVersion() => $_clearField(3);
}

class ProvenanceSource extends $pb.GeneratedMessage {
  factory ProvenanceSource({
    $core.String? status,
    $core.String? label,
  }) {
    final result = create();
    if (status != null) result.status = status;
    if (label != null) result.label = label;
    return result;
  }

  ProvenanceSource._();

  factory ProvenanceSource.fromBuffer($core.List<$core.int> data,
          [$pb.ExtensionRegistry registry = $pb.ExtensionRegistry.EMPTY]) =>
      create()..mergeFromBuffer(data, registry);
  factory ProvenanceSource.fromJson($core.String json,
          [$pb.ExtensionRegistry registry = $pb.ExtensionRegistry.EMPTY]) =>
      create()..mergeFromJson(json, registry);

  static final $pb.BuilderInfo _i = $pb.BuilderInfo(
      _omitMessageNames ? '' : 'ProvenanceSource',
      package:
          const $pb.PackageName(_omitMessageNames ? '' : 'stateaction.capture'),
      createEmptyInstance: create)
    ..aOS(1, _omitFieldNames ? '' : 'status')
    ..aOS(2, _omitFieldNames ? '' : 'label')
    ..hasRequiredFields = false;

  @$core.Deprecated('See https://github.com/google/protobuf.dart/issues/998.')
  ProvenanceSource clone() => deepCopy();
  @$core.Deprecated('See https://github.com/google/protobuf.dart/issues/998.')
  ProvenanceSource copyWith(void Function(ProvenanceSource) updates) =>
      super.copyWith((message) => updates(message as ProvenanceSource))
          as ProvenanceSource;

  @$core.override
  $pb.BuilderInfo get info_ => _i;

  @$core.pragma('dart2js:noInline')
  static ProvenanceSource create() => ProvenanceSource._();
  @$core.override
  ProvenanceSource createEmptyInstance() => create();
  @$core.pragma('dart2js:noInline')
  static ProvenanceSource getDefault() => _defaultInstance ??=
      $pb.GeneratedMessage.$_defaultFor<ProvenanceSource>(create);
  static ProvenanceSource? _defaultInstance;

  @$pb.TagNumber(1)
  $core.String get status => $_getSZ(0);
  @$pb.TagNumber(1)
  set status($core.String value) => $_setString(0, value);
  @$pb.TagNumber(1)
  $core.bool hasStatus() => $_has(0);
  @$pb.TagNumber(1)
  void clearStatus() => $_clearField(1);

  @$pb.TagNumber(2)
  $core.String get label => $_getSZ(1);
  @$pb.TagNumber(2)
  set label($core.String value) => $_setString(1, value);
  @$pb.TagNumber(2)
  $core.bool hasLabel() => $_has(1);
  @$pb.TagNumber(2)
  void clearLabel() => $_clearField(2);
}

class Provenance extends $pb.GeneratedMessage {
  factory Provenance({
    ProvenanceSource? camera,
    ProvenanceSource? encoder,
    ProvenanceSource? clock,
  }) {
    final result = create();
    if (camera != null) result.camera = camera;
    if (encoder != null) result.encoder = encoder;
    if (clock != null) result.clock = clock;
    return result;
  }

  Provenance._();

  factory Provenance.fromBuffer($core.List<$core.int> data,
          [$pb.ExtensionRegistry registry = $pb.ExtensionRegistry.EMPTY]) =>
      create()..mergeFromBuffer(data, registry);
  factory Provenance.fromJson($core.String json,
          [$pb.ExtensionRegistry registry = $pb.ExtensionRegistry.EMPTY]) =>
      create()..mergeFromJson(json, registry);

  static final $pb.BuilderInfo _i = $pb.BuilderInfo(
      _omitMessageNames ? '' : 'Provenance',
      package:
          const $pb.PackageName(_omitMessageNames ? '' : 'stateaction.capture'),
      createEmptyInstance: create)
    ..aOM<ProvenanceSource>(1, _omitFieldNames ? '' : 'camera',
        subBuilder: ProvenanceSource.create)
    ..aOM<ProvenanceSource>(2, _omitFieldNames ? '' : 'encoder',
        subBuilder: ProvenanceSource.create)
    ..aOM<ProvenanceSource>(3, _omitFieldNames ? '' : 'clock',
        subBuilder: ProvenanceSource.create)
    ..hasRequiredFields = false;

  @$core.Deprecated('See https://github.com/google/protobuf.dart/issues/998.')
  Provenance clone() => deepCopy();
  @$core.Deprecated('See https://github.com/google/protobuf.dart/issues/998.')
  Provenance copyWith(void Function(Provenance) updates) =>
      super.copyWith((message) => updates(message as Provenance)) as Provenance;

  @$core.override
  $pb.BuilderInfo get info_ => _i;

  @$core.pragma('dart2js:noInline')
  static Provenance create() => Provenance._();
  @$core.override
  Provenance createEmptyInstance() => create();
  @$core.pragma('dart2js:noInline')
  static Provenance getDefault() => _defaultInstance ??=
      $pb.GeneratedMessage.$_defaultFor<Provenance>(create);
  static Provenance? _defaultInstance;

  @$pb.TagNumber(1)
  ProvenanceSource get camera => $_getN(0);
  @$pb.TagNumber(1)
  set camera(ProvenanceSource value) => $_setField(1, value);
  @$pb.TagNumber(1)
  $core.bool hasCamera() => $_has(0);
  @$pb.TagNumber(1)
  void clearCamera() => $_clearField(1);
  @$pb.TagNumber(1)
  ProvenanceSource ensureCamera() => $_ensure(0);

  @$pb.TagNumber(2)
  ProvenanceSource get encoder => $_getN(1);
  @$pb.TagNumber(2)
  set encoder(ProvenanceSource value) => $_setField(2, value);
  @$pb.TagNumber(2)
  $core.bool hasEncoder() => $_has(1);
  @$pb.TagNumber(2)
  void clearEncoder() => $_clearField(2);
  @$pb.TagNumber(2)
  ProvenanceSource ensureEncoder() => $_ensure(1);

  @$pb.TagNumber(3)
  ProvenanceSource get clock => $_getN(2);
  @$pb.TagNumber(3)
  set clock(ProvenanceSource value) => $_setField(3, value);
  @$pb.TagNumber(3)
  $core.bool hasClock() => $_has(2);
  @$pb.TagNumber(3)
  void clearClock() => $_clearField(3);
  @$pb.TagNumber(3)
  ProvenanceSource ensureClock() => $_ensure(2);
}

class SimulationProvenance extends $pb.GeneratedMessage {
  factory SimulationProvenance({
    $core.String? qualification,
    $core.String? mappedTimelineSemantics,
    $core.bool? productionQualified,
    Provenance? provenance,
  }) {
    final result = create();
    if (qualification != null) result.qualification = qualification;
    if (mappedTimelineSemantics != null)
      result.mappedTimelineSemantics = mappedTimelineSemantics;
    if (productionQualified != null)
      result.productionQualified = productionQualified;
    if (provenance != null) result.provenance = provenance;
    return result;
  }

  SimulationProvenance._();

  factory SimulationProvenance.fromBuffer($core.List<$core.int> data,
          [$pb.ExtensionRegistry registry = $pb.ExtensionRegistry.EMPTY]) =>
      create()..mergeFromBuffer(data, registry);
  factory SimulationProvenance.fromJson($core.String json,
          [$pb.ExtensionRegistry registry = $pb.ExtensionRegistry.EMPTY]) =>
      create()..mergeFromJson(json, registry);

  static final $pb.BuilderInfo _i = $pb.BuilderInfo(
      _omitMessageNames ? '' : 'SimulationProvenance',
      package:
          const $pb.PackageName(_omitMessageNames ? '' : 'stateaction.capture'),
      createEmptyInstance: create)
    ..aOS(1, _omitFieldNames ? '' : 'qualification')
    ..aOS(2, _omitFieldNames ? '' : 'mappedTimelineSemantics')
    ..aOB(3, _omitFieldNames ? '' : 'productionQualified')
    ..aOM<Provenance>(4, _omitFieldNames ? '' : 'provenance',
        subBuilder: Provenance.create)
    ..hasRequiredFields = false;

  @$core.Deprecated('See https://github.com/google/protobuf.dart/issues/998.')
  SimulationProvenance clone() => deepCopy();
  @$core.Deprecated('See https://github.com/google/protobuf.dart/issues/998.')
  SimulationProvenance copyWith(void Function(SimulationProvenance) updates) =>
      super.copyWith((message) => updates(message as SimulationProvenance))
          as SimulationProvenance;

  @$core.override
  $pb.BuilderInfo get info_ => _i;

  @$core.pragma('dart2js:noInline')
  static SimulationProvenance create() => SimulationProvenance._();
  @$core.override
  SimulationProvenance createEmptyInstance() => create();
  @$core.pragma('dart2js:noInline')
  static SimulationProvenance getDefault() => _defaultInstance ??=
      $pb.GeneratedMessage.$_defaultFor<SimulationProvenance>(create);
  static SimulationProvenance? _defaultInstance;

  @$pb.TagNumber(1)
  $core.String get qualification => $_getSZ(0);
  @$pb.TagNumber(1)
  set qualification($core.String value) => $_setString(0, value);
  @$pb.TagNumber(1)
  $core.bool hasQualification() => $_has(0);
  @$pb.TagNumber(1)
  void clearQualification() => $_clearField(1);

  @$pb.TagNumber(2)
  $core.String get mappedTimelineSemantics => $_getSZ(1);
  @$pb.TagNumber(2)
  set mappedTimelineSemantics($core.String value) => $_setString(1, value);
  @$pb.TagNumber(2)
  $core.bool hasMappedTimelineSemantics() => $_has(1);
  @$pb.TagNumber(2)
  void clearMappedTimelineSemantics() => $_clearField(2);

  @$pb.TagNumber(3)
  $core.bool get productionQualified => $_getBF(2);
  @$pb.TagNumber(3)
  set productionQualified($core.bool value) => $_setBool(2, value);
  @$pb.TagNumber(3)
  $core.bool hasProductionQualified() => $_has(2);
  @$pb.TagNumber(3)
  void clearProductionQualified() => $_clearField(3);

  @$pb.TagNumber(4)
  Provenance get provenance => $_getN(3);
  @$pb.TagNumber(4)
  set provenance(Provenance value) => $_setField(4, value);
  @$pb.TagNumber(4)
  $core.bool hasProvenance() => $_has(3);
  @$pb.TagNumber(4)
  void clearProvenance() => $_clearField(4);
  @$pb.TagNumber(4)
  Provenance ensureProvenance() => $_ensure(3);
}

class RecordingCreate extends $pb.GeneratedMessage {
  factory RecordingCreate({
    $core.String? clientRecordingId,
    $core.String? captureFormat,
    $core.String? rgbProfile,
    $core.String? startedAt,
    Device? device,
    SimulationProvenance? simulation,
  }) {
    final result = create();
    if (clientRecordingId != null) result.clientRecordingId = clientRecordingId;
    if (captureFormat != null) result.captureFormat = captureFormat;
    if (rgbProfile != null) result.rgbProfile = rgbProfile;
    if (startedAt != null) result.startedAt = startedAt;
    if (device != null) result.device = device;
    if (simulation != null) result.simulation = simulation;
    return result;
  }

  RecordingCreate._();

  factory RecordingCreate.fromBuffer($core.List<$core.int> data,
          [$pb.ExtensionRegistry registry = $pb.ExtensionRegistry.EMPTY]) =>
      create()..mergeFromBuffer(data, registry);
  factory RecordingCreate.fromJson($core.String json,
          [$pb.ExtensionRegistry registry = $pb.ExtensionRegistry.EMPTY]) =>
      create()..mergeFromJson(json, registry);

  static final $pb.BuilderInfo _i = $pb.BuilderInfo(
      _omitMessageNames ? '' : 'RecordingCreate',
      package:
          const $pb.PackageName(_omitMessageNames ? '' : 'stateaction.capture'),
      createEmptyInstance: create)
    ..aOS(1, _omitFieldNames ? '' : 'clientRecordingId')
    ..aOS(2, _omitFieldNames ? '' : 'captureFormat')
    ..aOS(3, _omitFieldNames ? '' : 'rgbProfile')
    ..aOS(4, _omitFieldNames ? '' : 'startedAt')
    ..aOM<Device>(5, _omitFieldNames ? '' : 'device', subBuilder: Device.create)
    ..aOM<SimulationProvenance>(6, _omitFieldNames ? '' : 'simulation',
        subBuilder: SimulationProvenance.create)
    ..hasRequiredFields = false;

  @$core.Deprecated('See https://github.com/google/protobuf.dart/issues/998.')
  RecordingCreate clone() => deepCopy();
  @$core.Deprecated('See https://github.com/google/protobuf.dart/issues/998.')
  RecordingCreate copyWith(void Function(RecordingCreate) updates) =>
      super.copyWith((message) => updates(message as RecordingCreate))
          as RecordingCreate;

  @$core.override
  $pb.BuilderInfo get info_ => _i;

  @$core.pragma('dart2js:noInline')
  static RecordingCreate create() => RecordingCreate._();
  @$core.override
  RecordingCreate createEmptyInstance() => create();
  @$core.pragma('dart2js:noInline')
  static RecordingCreate getDefault() => _defaultInstance ??=
      $pb.GeneratedMessage.$_defaultFor<RecordingCreate>(create);
  static RecordingCreate? _defaultInstance;

  @$pb.TagNumber(1)
  $core.String get clientRecordingId => $_getSZ(0);
  @$pb.TagNumber(1)
  set clientRecordingId($core.String value) => $_setString(0, value);
  @$pb.TagNumber(1)
  $core.bool hasClientRecordingId() => $_has(0);
  @$pb.TagNumber(1)
  void clearClientRecordingId() => $_clearField(1);

  @$pb.TagNumber(2)
  $core.String get captureFormat => $_getSZ(1);
  @$pb.TagNumber(2)
  set captureFormat($core.String value) => $_setString(1, value);
  @$pb.TagNumber(2)
  $core.bool hasCaptureFormat() => $_has(1);
  @$pb.TagNumber(2)
  void clearCaptureFormat() => $_clearField(2);

  @$pb.TagNumber(3)
  $core.String get rgbProfile => $_getSZ(2);
  @$pb.TagNumber(3)
  set rgbProfile($core.String value) => $_setString(2, value);
  @$pb.TagNumber(3)
  $core.bool hasRgbProfile() => $_has(2);
  @$pb.TagNumber(3)
  void clearRgbProfile() => $_clearField(3);

  @$pb.TagNumber(4)
  $core.String get startedAt => $_getSZ(3);
  @$pb.TagNumber(4)
  set startedAt($core.String value) => $_setString(3, value);
  @$pb.TagNumber(4)
  $core.bool hasStartedAt() => $_has(3);
  @$pb.TagNumber(4)
  void clearStartedAt() => $_clearField(4);

  @$pb.TagNumber(5)
  Device get device => $_getN(4);
  @$pb.TagNumber(5)
  set device(Device value) => $_setField(5, value);
  @$pb.TagNumber(5)
  $core.bool hasDevice() => $_has(4);
  @$pb.TagNumber(5)
  void clearDevice() => $_clearField(5);
  @$pb.TagNumber(5)
  Device ensureDevice() => $_ensure(4);

  @$pb.TagNumber(6)
  SimulationProvenance get simulation => $_getN(5);
  @$pb.TagNumber(6)
  set simulation(SimulationProvenance value) => $_setField(6, value);
  @$pb.TagNumber(6)
  $core.bool hasSimulation() => $_has(5);
  @$pb.TagNumber(6)
  void clearSimulation() => $_clearField(6);
  @$pb.TagNumber(6)
  SimulationProvenance ensureSimulation() => $_ensure(5);
}

class InventoryFile extends $pb.GeneratedMessage {
  factory InventoryFile({
    $core.String? fileId,
    $core.String? role,
    $fixnum.Int64? sizeBytes,
    $core.String? sha256,
    $core.bool? required,
  }) {
    final result = create();
    if (fileId != null) result.fileId = fileId;
    if (role != null) result.role = role;
    if (sizeBytes != null) result.sizeBytes = sizeBytes;
    if (sha256 != null) result.sha256 = sha256;
    if (required != null) result.required = required;
    return result;
  }

  InventoryFile._();

  factory InventoryFile.fromBuffer($core.List<$core.int> data,
          [$pb.ExtensionRegistry registry = $pb.ExtensionRegistry.EMPTY]) =>
      create()..mergeFromBuffer(data, registry);
  factory InventoryFile.fromJson($core.String json,
          [$pb.ExtensionRegistry registry = $pb.ExtensionRegistry.EMPTY]) =>
      create()..mergeFromJson(json, registry);

  static final $pb.BuilderInfo _i = $pb.BuilderInfo(
      _omitMessageNames ? '' : 'InventoryFile',
      package:
          const $pb.PackageName(_omitMessageNames ? '' : 'stateaction.capture'),
      createEmptyInstance: create)
    ..aOS(1, _omitFieldNames ? '' : 'fileId')
    ..aOS(2, _omitFieldNames ? '' : 'role')
    ..a<$fixnum.Int64>(
        3, _omitFieldNames ? '' : 'sizeBytes', $pb.PbFieldType.OU6,
        defaultOrMaker: $fixnum.Int64.ZERO)
    ..aOS(4, _omitFieldNames ? '' : 'sha256')
    ..aOB(5, _omitFieldNames ? '' : 'required')
    ..hasRequiredFields = false;

  @$core.Deprecated('See https://github.com/google/protobuf.dart/issues/998.')
  InventoryFile clone() => deepCopy();
  @$core.Deprecated('See https://github.com/google/protobuf.dart/issues/998.')
  InventoryFile copyWith(void Function(InventoryFile) updates) =>
      super.copyWith((message) => updates(message as InventoryFile))
          as InventoryFile;

  @$core.override
  $pb.BuilderInfo get info_ => _i;

  @$core.pragma('dart2js:noInline')
  static InventoryFile create() => InventoryFile._();
  @$core.override
  InventoryFile createEmptyInstance() => create();
  @$core.pragma('dart2js:noInline')
  static InventoryFile getDefault() => _defaultInstance ??=
      $pb.GeneratedMessage.$_defaultFor<InventoryFile>(create);
  static InventoryFile? _defaultInstance;

  @$pb.TagNumber(1)
  $core.String get fileId => $_getSZ(0);
  @$pb.TagNumber(1)
  set fileId($core.String value) => $_setString(0, value);
  @$pb.TagNumber(1)
  $core.bool hasFileId() => $_has(0);
  @$pb.TagNumber(1)
  void clearFileId() => $_clearField(1);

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

  @$pb.TagNumber(5)
  $core.bool get required => $_getBF(4);
  @$pb.TagNumber(5)
  set required($core.bool value) => $_setBool(4, value);
  @$pb.TagNumber(5)
  $core.bool hasRequired() => $_has(4);
  @$pb.TagNumber(5)
  void clearRequired() => $_clearField(5);
}

class RecordingSeal extends $pb.GeneratedMessage {
  factory RecordingSeal({
    $core.Iterable<InventoryFile>? files,
  }) {
    final result = create();
    if (files != null) result.files.addAll(files);
    return result;
  }

  RecordingSeal._();

  factory RecordingSeal.fromBuffer($core.List<$core.int> data,
          [$pb.ExtensionRegistry registry = $pb.ExtensionRegistry.EMPTY]) =>
      create()..mergeFromBuffer(data, registry);
  factory RecordingSeal.fromJson($core.String json,
          [$pb.ExtensionRegistry registry = $pb.ExtensionRegistry.EMPTY]) =>
      create()..mergeFromJson(json, registry);

  static final $pb.BuilderInfo _i = $pb.BuilderInfo(
      _omitMessageNames ? '' : 'RecordingSeal',
      package:
          const $pb.PackageName(_omitMessageNames ? '' : 'stateaction.capture'),
      createEmptyInstance: create)
    ..pPM<InventoryFile>(1, _omitFieldNames ? '' : 'files',
        subBuilder: InventoryFile.create)
    ..hasRequiredFields = false;

  @$core.Deprecated('See https://github.com/google/protobuf.dart/issues/998.')
  RecordingSeal clone() => deepCopy();
  @$core.Deprecated('See https://github.com/google/protobuf.dart/issues/998.')
  RecordingSeal copyWith(void Function(RecordingSeal) updates) =>
      super.copyWith((message) => updates(message as RecordingSeal))
          as RecordingSeal;

  @$core.override
  $pb.BuilderInfo get info_ => _i;

  @$core.pragma('dart2js:noInline')
  static RecordingSeal create() => RecordingSeal._();
  @$core.override
  RecordingSeal createEmptyInstance() => create();
  @$core.pragma('dart2js:noInline')
  static RecordingSeal getDefault() => _defaultInstance ??=
      $pb.GeneratedMessage.$_defaultFor<RecordingSeal>(create);
  static RecordingSeal? _defaultInstance;

  @$pb.TagNumber(1)
  $pb.PbList<InventoryFile> get files => $_getList(0);
}

class RecordingFile extends $pb.GeneratedMessage {
  factory RecordingFile({
    $core.String? fileId,
    $core.String? role,
    $fixnum.Int64? sizeBytes,
    $core.String? sha256,
    $core.bool? required,
    $core.String? state,
  }) {
    final result = create();
    if (fileId != null) result.fileId = fileId;
    if (role != null) result.role = role;
    if (sizeBytes != null) result.sizeBytes = sizeBytes;
    if (sha256 != null) result.sha256 = sha256;
    if (required != null) result.required = required;
    if (state != null) result.state = state;
    return result;
  }

  RecordingFile._();

  factory RecordingFile.fromBuffer($core.List<$core.int> data,
          [$pb.ExtensionRegistry registry = $pb.ExtensionRegistry.EMPTY]) =>
      create()..mergeFromBuffer(data, registry);
  factory RecordingFile.fromJson($core.String json,
          [$pb.ExtensionRegistry registry = $pb.ExtensionRegistry.EMPTY]) =>
      create()..mergeFromJson(json, registry);

  static final $pb.BuilderInfo _i = $pb.BuilderInfo(
      _omitMessageNames ? '' : 'RecordingFile',
      package:
          const $pb.PackageName(_omitMessageNames ? '' : 'stateaction.capture'),
      createEmptyInstance: create)
    ..aOS(1, _omitFieldNames ? '' : 'fileId')
    ..aOS(2, _omitFieldNames ? '' : 'role')
    ..a<$fixnum.Int64>(
        3, _omitFieldNames ? '' : 'sizeBytes', $pb.PbFieldType.OU6,
        defaultOrMaker: $fixnum.Int64.ZERO)
    ..aOS(4, _omitFieldNames ? '' : 'sha256')
    ..aOB(5, _omitFieldNames ? '' : 'required')
    ..aOS(6, _omitFieldNames ? '' : 'state')
    ..hasRequiredFields = false;

  @$core.Deprecated('See https://github.com/google/protobuf.dart/issues/998.')
  RecordingFile clone() => deepCopy();
  @$core.Deprecated('See https://github.com/google/protobuf.dart/issues/998.')
  RecordingFile copyWith(void Function(RecordingFile) updates) =>
      super.copyWith((message) => updates(message as RecordingFile))
          as RecordingFile;

  @$core.override
  $pb.BuilderInfo get info_ => _i;

  @$core.pragma('dart2js:noInline')
  static RecordingFile create() => RecordingFile._();
  @$core.override
  RecordingFile createEmptyInstance() => create();
  @$core.pragma('dart2js:noInline')
  static RecordingFile getDefault() => _defaultInstance ??=
      $pb.GeneratedMessage.$_defaultFor<RecordingFile>(create);
  static RecordingFile? _defaultInstance;

  @$pb.TagNumber(1)
  $core.String get fileId => $_getSZ(0);
  @$pb.TagNumber(1)
  set fileId($core.String value) => $_setString(0, value);
  @$pb.TagNumber(1)
  $core.bool hasFileId() => $_has(0);
  @$pb.TagNumber(1)
  void clearFileId() => $_clearField(1);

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

  @$pb.TagNumber(5)
  $core.bool get required => $_getBF(4);
  @$pb.TagNumber(5)
  set required($core.bool value) => $_setBool(4, value);
  @$pb.TagNumber(5)
  $core.bool hasRequired() => $_has(4);
  @$pb.TagNumber(5)
  void clearRequired() => $_clearField(5);

  @$pb.TagNumber(6)
  $core.String get state => $_getSZ(5);
  @$pb.TagNumber(6)
  set state($core.String value) => $_setString(5, value);
  @$pb.TagNumber(6)
  $core.bool hasState() => $_has(5);
  @$pb.TagNumber(6)
  void clearState() => $_clearField(6);
}

class Recording extends $pb.GeneratedMessage {
  factory Recording({
    $core.String? recordingId,
    $core.String? clientRecordingId,
    $core.String? ownerUserId,
    $core.String? status,
    $core.String? rgbProfile,
    $core.String? createdAt,
    $core.Iterable<RecordingFile>? files,
    $core.Iterable<$core.String>? missingRequiredRoles,
    SimulationProvenance? simulation,
  }) {
    final result = create();
    if (recordingId != null) result.recordingId = recordingId;
    if (clientRecordingId != null) result.clientRecordingId = clientRecordingId;
    if (ownerUserId != null) result.ownerUserId = ownerUserId;
    if (status != null) result.status = status;
    if (rgbProfile != null) result.rgbProfile = rgbProfile;
    if (createdAt != null) result.createdAt = createdAt;
    if (files != null) result.files.addAll(files);
    if (missingRequiredRoles != null)
      result.missingRequiredRoles.addAll(missingRequiredRoles);
    if (simulation != null) result.simulation = simulation;
    return result;
  }

  Recording._();

  factory Recording.fromBuffer($core.List<$core.int> data,
          [$pb.ExtensionRegistry registry = $pb.ExtensionRegistry.EMPTY]) =>
      create()..mergeFromBuffer(data, registry);
  factory Recording.fromJson($core.String json,
          [$pb.ExtensionRegistry registry = $pb.ExtensionRegistry.EMPTY]) =>
      create()..mergeFromJson(json, registry);

  static final $pb.BuilderInfo _i = $pb.BuilderInfo(
      _omitMessageNames ? '' : 'Recording',
      package:
          const $pb.PackageName(_omitMessageNames ? '' : 'stateaction.capture'),
      createEmptyInstance: create)
    ..aOS(1, _omitFieldNames ? '' : 'recordingId')
    ..aOS(2, _omitFieldNames ? '' : 'clientRecordingId')
    ..aOS(3, _omitFieldNames ? '' : 'ownerUserId')
    ..aOS(4, _omitFieldNames ? '' : 'status')
    ..aOS(5, _omitFieldNames ? '' : 'rgbProfile')
    ..aOS(6, _omitFieldNames ? '' : 'createdAt')
    ..pPM<RecordingFile>(7, _omitFieldNames ? '' : 'files',
        subBuilder: RecordingFile.create)
    ..pPS(8, _omitFieldNames ? '' : 'missingRequiredRoles')
    ..aOM<SimulationProvenance>(9, _omitFieldNames ? '' : 'simulation',
        subBuilder: SimulationProvenance.create)
    ..hasRequiredFields = false;

  @$core.Deprecated('See https://github.com/google/protobuf.dart/issues/998.')
  Recording clone() => deepCopy();
  @$core.Deprecated('See https://github.com/google/protobuf.dart/issues/998.')
  Recording copyWith(void Function(Recording) updates) =>
      super.copyWith((message) => updates(message as Recording)) as Recording;

  @$core.override
  $pb.BuilderInfo get info_ => _i;

  @$core.pragma('dart2js:noInline')
  static Recording create() => Recording._();
  @$core.override
  Recording createEmptyInstance() => create();
  @$core.pragma('dart2js:noInline')
  static Recording getDefault() =>
      _defaultInstance ??= $pb.GeneratedMessage.$_defaultFor<Recording>(create);
  static Recording? _defaultInstance;

  @$pb.TagNumber(1)
  $core.String get recordingId => $_getSZ(0);
  @$pb.TagNumber(1)
  set recordingId($core.String value) => $_setString(0, value);
  @$pb.TagNumber(1)
  $core.bool hasRecordingId() => $_has(0);
  @$pb.TagNumber(1)
  void clearRecordingId() => $_clearField(1);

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
  $core.String get status => $_getSZ(3);
  @$pb.TagNumber(4)
  set status($core.String value) => $_setString(3, value);
  @$pb.TagNumber(4)
  $core.bool hasStatus() => $_has(3);
  @$pb.TagNumber(4)
  void clearStatus() => $_clearField(4);

  @$pb.TagNumber(5)
  $core.String get rgbProfile => $_getSZ(4);
  @$pb.TagNumber(5)
  set rgbProfile($core.String value) => $_setString(4, value);
  @$pb.TagNumber(5)
  $core.bool hasRgbProfile() => $_has(4);
  @$pb.TagNumber(5)
  void clearRgbProfile() => $_clearField(5);

  @$pb.TagNumber(6)
  $core.String get createdAt => $_getSZ(5);
  @$pb.TagNumber(6)
  set createdAt($core.String value) => $_setString(5, value);
  @$pb.TagNumber(6)
  $core.bool hasCreatedAt() => $_has(5);
  @$pb.TagNumber(6)
  void clearCreatedAt() => $_clearField(6);

  @$pb.TagNumber(7)
  $pb.PbList<RecordingFile> get files => $_getList(6);

  @$pb.TagNumber(8)
  $pb.PbList<$core.String> get missingRequiredRoles => $_getList(7);

  @$pb.TagNumber(9)
  SimulationProvenance get simulation => $_getN(8);
  @$pb.TagNumber(9)
  set simulation(SimulationProvenance value) => $_setField(9, value);
  @$pb.TagNumber(9)
  $core.bool hasSimulation() => $_has(8);
  @$pb.TagNumber(9)
  void clearSimulation() => $_clearField(9);
  @$pb.TagNumber(9)
  SimulationProvenance ensureSimulation() => $_ensure(8);
}

class RecordingRegistration extends $pb.GeneratedMessage {
  factory RecordingRegistration({
    Recording? recording,
    $core.String? collectionPermissionRef,
  }) {
    final result = create();
    if (recording != null) result.recording = recording;
    if (collectionPermissionRef != null)
      result.collectionPermissionRef = collectionPermissionRef;
    return result;
  }

  RecordingRegistration._();

  factory RecordingRegistration.fromBuffer($core.List<$core.int> data,
          [$pb.ExtensionRegistry registry = $pb.ExtensionRegistry.EMPTY]) =>
      create()..mergeFromBuffer(data, registry);
  factory RecordingRegistration.fromJson($core.String json,
          [$pb.ExtensionRegistry registry = $pb.ExtensionRegistry.EMPTY]) =>
      create()..mergeFromJson(json, registry);

  static final $pb.BuilderInfo _i = $pb.BuilderInfo(
      _omitMessageNames ? '' : 'RecordingRegistration',
      package:
          const $pb.PackageName(_omitMessageNames ? '' : 'stateaction.capture'),
      createEmptyInstance: create)
    ..aOM<Recording>(1, _omitFieldNames ? '' : 'recording',
        subBuilder: Recording.create)
    ..aOS(2, _omitFieldNames ? '' : 'collectionPermissionRef')
    ..hasRequiredFields = false;

  @$core.Deprecated('See https://github.com/google/protobuf.dart/issues/998.')
  RecordingRegistration clone() => deepCopy();
  @$core.Deprecated('See https://github.com/google/protobuf.dart/issues/998.')
  RecordingRegistration copyWith(
          void Function(RecordingRegistration) updates) =>
      super.copyWith((message) => updates(message as RecordingRegistration))
          as RecordingRegistration;

  @$core.override
  $pb.BuilderInfo get info_ => _i;

  @$core.pragma('dart2js:noInline')
  static RecordingRegistration create() => RecordingRegistration._();
  @$core.override
  RecordingRegistration createEmptyInstance() => create();
  @$core.pragma('dart2js:noInline')
  static RecordingRegistration getDefault() => _defaultInstance ??=
      $pb.GeneratedMessage.$_defaultFor<RecordingRegistration>(create);
  static RecordingRegistration? _defaultInstance;

  @$pb.TagNumber(1)
  Recording get recording => $_getN(0);
  @$pb.TagNumber(1)
  set recording(Recording value) => $_setField(1, value);
  @$pb.TagNumber(1)
  $core.bool hasRecording() => $_has(0);
  @$pb.TagNumber(1)
  void clearRecording() => $_clearField(1);
  @$pb.TagNumber(1)
  Recording ensureRecording() => $_ensure(0);

  @$pb.TagNumber(2)
  $core.String get collectionPermissionRef => $_getSZ(1);
  @$pb.TagNumber(2)
  set collectionPermissionRef($core.String value) => $_setString(1, value);
  @$pb.TagNumber(2)
  $core.bool hasCollectionPermissionRef() => $_has(1);
  @$pb.TagNumber(2)
  void clearCollectionPermissionRef() => $_clearField(2);
}

enum RecordingSuccess_Data { registration, recording, notSet }

class RecordingSuccess extends $pb.GeneratedMessage {
  factory RecordingSuccess({
    $core.String? requestId,
    RecordingRegistration? registration,
    Recording? recording,
  }) {
    final result = create();
    if (requestId != null) result.requestId = requestId;
    if (registration != null) result.registration = registration;
    if (recording != null) result.recording = recording;
    return result;
  }

  RecordingSuccess._();

  factory RecordingSuccess.fromBuffer($core.List<$core.int> data,
          [$pb.ExtensionRegistry registry = $pb.ExtensionRegistry.EMPTY]) =>
      create()..mergeFromBuffer(data, registry);
  factory RecordingSuccess.fromJson($core.String json,
          [$pb.ExtensionRegistry registry = $pb.ExtensionRegistry.EMPTY]) =>
      create()..mergeFromJson(json, registry);

  static const $core.Map<$core.int, RecordingSuccess_Data>
      _RecordingSuccess_DataByTag = {
    2: RecordingSuccess_Data.registration,
    3: RecordingSuccess_Data.recording,
    0: RecordingSuccess_Data.notSet
  };
  static final $pb.BuilderInfo _i = $pb.BuilderInfo(
      _omitMessageNames ? '' : 'RecordingSuccess',
      package:
          const $pb.PackageName(_omitMessageNames ? '' : 'stateaction.capture'),
      createEmptyInstance: create)
    ..oo(0, [2, 3])
    ..aOS(1, _omitFieldNames ? '' : 'requestId')
    ..aOM<RecordingRegistration>(2, _omitFieldNames ? '' : 'registration',
        subBuilder: RecordingRegistration.create)
    ..aOM<Recording>(3, _omitFieldNames ? '' : 'recording',
        subBuilder: Recording.create)
    ..hasRequiredFields = false;

  @$core.Deprecated('See https://github.com/google/protobuf.dart/issues/998.')
  RecordingSuccess clone() => deepCopy();
  @$core.Deprecated('See https://github.com/google/protobuf.dart/issues/998.')
  RecordingSuccess copyWith(void Function(RecordingSuccess) updates) =>
      super.copyWith((message) => updates(message as RecordingSuccess))
          as RecordingSuccess;

  @$core.override
  $pb.BuilderInfo get info_ => _i;

  @$core.pragma('dart2js:noInline')
  static RecordingSuccess create() => RecordingSuccess._();
  @$core.override
  RecordingSuccess createEmptyInstance() => create();
  @$core.pragma('dart2js:noInline')
  static RecordingSuccess getDefault() => _defaultInstance ??=
      $pb.GeneratedMessage.$_defaultFor<RecordingSuccess>(create);
  static RecordingSuccess? _defaultInstance;

  @$pb.TagNumber(2)
  @$pb.TagNumber(3)
  RecordingSuccess_Data whichData() =>
      _RecordingSuccess_DataByTag[$_whichOneof(0)]!;
  @$pb.TagNumber(2)
  @$pb.TagNumber(3)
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
  RecordingRegistration get registration => $_getN(1);
  @$pb.TagNumber(2)
  set registration(RecordingRegistration value) => $_setField(2, value);
  @$pb.TagNumber(2)
  $core.bool hasRegistration() => $_has(1);
  @$pb.TagNumber(2)
  void clearRegistration() => $_clearField(2);
  @$pb.TagNumber(2)
  RecordingRegistration ensureRegistration() => $_ensure(1);

  @$pb.TagNumber(3)
  Recording get recording => $_getN(2);
  @$pb.TagNumber(3)
  set recording(Recording value) => $_setField(3, value);
  @$pb.TagNumber(3)
  $core.bool hasRecording() => $_has(2);
  @$pb.TagNumber(3)
  void clearRecording() => $_clearField(3);
  @$pb.TagNumber(3)
  Recording ensureRecording() => $_ensure(2);
}

const $core.bool _omitFieldNames =
    $core.bool.fromEnvironment('protobuf.omit_field_names');
const $core.bool _omitMessageNames =
    $core.bool.fromEnvironment('protobuf.omit_message_names');
