// This is a generated file - do not edit.
//
// Generated from me.proto.

// @dart = 3.3

// ignore_for_file: annotate_overrides, camel_case_types, comment_references
// ignore_for_file: constant_identifier_names
// ignore_for_file: curly_braces_in_flow_control_structures
// ignore_for_file: deprecated_member_use_from_same_package, library_prefixes
// ignore_for_file: non_constant_identifier_names, prefer_relative_imports

import 'dart:core' as $core;

import 'package:protobuf/protobuf.dart' as $pb;

export 'package:protobuf/protobuf.dart' show GeneratedMessageGenericExtensions;

class Me_User extends $pb.GeneratedMessage {
  factory Me_User({
    $core.String? id,
    $core.String? email,
    $core.String? name,
  }) {
    final result = create();
    if (id != null) result.id = id;
    if (email != null) result.email = email;
    if (name != null) result.name = name;
    return result;
  }

  Me_User._();

  factory Me_User.fromBuffer($core.List<$core.int> data,
          [$pb.ExtensionRegistry registry = $pb.ExtensionRegistry.EMPTY]) =>
      create()..mergeFromBuffer(data, registry);
  factory Me_User.fromJson($core.String json,
          [$pb.ExtensionRegistry registry = $pb.ExtensionRegistry.EMPTY]) =>
      create()..mergeFromJson(json, registry);

  static final $pb.BuilderInfo _i = $pb.BuilderInfo(
      _omitMessageNames ? '' : 'Me.User',
      package:
          const $pb.PackageName(_omitMessageNames ? '' : 'stateaction.capture'),
      createEmptyInstance: create)
    ..aOS(1, _omitFieldNames ? '' : 'id')
    ..aOS(2, _omitFieldNames ? '' : 'email')
    ..aOS(3, _omitFieldNames ? '' : 'name')
    ..hasRequiredFields = false;

  @$core.Deprecated('See https://github.com/google/protobuf.dart/issues/998.')
  Me_User clone() => deepCopy();
  @$core.Deprecated('See https://github.com/google/protobuf.dart/issues/998.')
  Me_User copyWith(void Function(Me_User) updates) =>
      super.copyWith((message) => updates(message as Me_User)) as Me_User;

  @$core.override
  $pb.BuilderInfo get info_ => _i;

  @$core.pragma('dart2js:noInline')
  static Me_User create() => Me_User._();
  @$core.override
  Me_User createEmptyInstance() => create();
  @$core.pragma('dart2js:noInline')
  static Me_User getDefault() =>
      _defaultInstance ??= $pb.GeneratedMessage.$_defaultFor<Me_User>(create);
  static Me_User? _defaultInstance;

  @$pb.TagNumber(1)
  $core.String get id => $_getSZ(0);
  @$pb.TagNumber(1)
  set id($core.String value) => $_setString(0, value);
  @$pb.TagNumber(1)
  $core.bool hasId() => $_has(0);
  @$pb.TagNumber(1)
  void clearId() => $_clearField(1);

  @$pb.TagNumber(2)
  $core.String get email => $_getSZ(1);
  @$pb.TagNumber(2)
  set email($core.String value) => $_setString(1, value);
  @$pb.TagNumber(2)
  $core.bool hasEmail() => $_has(1);
  @$pb.TagNumber(2)
  void clearEmail() => $_clearField(2);

  /// An empty display name is valid. Presence distinguishes it from a missing name.
  @$pb.TagNumber(3)
  $core.String get name => $_getSZ(2);
  @$pb.TagNumber(3)
  set name($core.String value) => $_setString(2, value);
  @$pb.TagNumber(3)
  $core.bool hasName() => $_has(2);
  @$pb.TagNumber(3)
  void clearName() => $_clearField(3);
}

class Me_Access extends $pb.GeneratedMessage {
  factory Me_Access({
    $core.String? status,
    $core.Iterable<$core.String>? roles,
  }) {
    final result = create();
    if (status != null) result.status = status;
    if (roles != null) result.roles.addAll(roles);
    return result;
  }

  Me_Access._();

  factory Me_Access.fromBuffer($core.List<$core.int> data,
          [$pb.ExtensionRegistry registry = $pb.ExtensionRegistry.EMPTY]) =>
      create()..mergeFromBuffer(data, registry);
  factory Me_Access.fromJson($core.String json,
          [$pb.ExtensionRegistry registry = $pb.ExtensionRegistry.EMPTY]) =>
      create()..mergeFromJson(json, registry);

  static final $pb.BuilderInfo _i = $pb.BuilderInfo(
      _omitMessageNames ? '' : 'Me.Access',
      package:
          const $pb.PackageName(_omitMessageNames ? '' : 'stateaction.capture'),
      createEmptyInstance: create)
    ..aOS(1, _omitFieldNames ? '' : 'status')
    ..pPS(2, _omitFieldNames ? '' : 'roles')
    ..hasRequiredFields = false;

  @$core.Deprecated('See https://github.com/google/protobuf.dart/issues/998.')
  Me_Access clone() => deepCopy();
  @$core.Deprecated('See https://github.com/google/protobuf.dart/issues/998.')
  Me_Access copyWith(void Function(Me_Access) updates) =>
      super.copyWith((message) => updates(message as Me_Access)) as Me_Access;

  @$core.override
  $pb.BuilderInfo get info_ => _i;

  @$core.pragma('dart2js:noInline')
  static Me_Access create() => Me_Access._();
  @$core.override
  Me_Access createEmptyInstance() => create();
  @$core.pragma('dart2js:noInline')
  static Me_Access getDefault() =>
      _defaultInstance ??= $pb.GeneratedMessage.$_defaultFor<Me_Access>(create);
  static Me_Access? _defaultInstance;

  @$pb.TagNumber(1)
  $core.String get status => $_getSZ(0);
  @$pb.TagNumber(1)
  set status($core.String value) => $_setString(0, value);
  @$pb.TagNumber(1)
  $core.bool hasStatus() => $_has(0);
  @$pb.TagNumber(1)
  void clearStatus() => $_clearField(1);

  @$pb.TagNumber(2)
  $pb.PbList<$core.String> get roles => $_getList(1);
}

class Me_Session extends $pb.GeneratedMessage {
  factory Me_Session({
    $core.String? expiresAt,
  }) {
    final result = create();
    if (expiresAt != null) result.expiresAt = expiresAt;
    return result;
  }

  Me_Session._();

  factory Me_Session.fromBuffer($core.List<$core.int> data,
          [$pb.ExtensionRegistry registry = $pb.ExtensionRegistry.EMPTY]) =>
      create()..mergeFromBuffer(data, registry);
  factory Me_Session.fromJson($core.String json,
          [$pb.ExtensionRegistry registry = $pb.ExtensionRegistry.EMPTY]) =>
      create()..mergeFromJson(json, registry);

  static final $pb.BuilderInfo _i = $pb.BuilderInfo(
      _omitMessageNames ? '' : 'Me.Session',
      package:
          const $pb.PackageName(_omitMessageNames ? '' : 'stateaction.capture'),
      createEmptyInstance: create)
    ..aOS(1, _omitFieldNames ? '' : 'expiresAt')
    ..hasRequiredFields = false;

  @$core.Deprecated('See https://github.com/google/protobuf.dart/issues/998.')
  Me_Session clone() => deepCopy();
  @$core.Deprecated('See https://github.com/google/protobuf.dart/issues/998.')
  Me_Session copyWith(void Function(Me_Session) updates) =>
      super.copyWith((message) => updates(message as Me_Session)) as Me_Session;

  @$core.override
  $pb.BuilderInfo get info_ => _i;

  @$core.pragma('dart2js:noInline')
  static Me_Session create() => Me_Session._();
  @$core.override
  Me_Session createEmptyInstance() => create();
  @$core.pragma('dart2js:noInline')
  static Me_Session getDefault() => _defaultInstance ??=
      $pb.GeneratedMessage.$_defaultFor<Me_Session>(create);
  static Me_Session? _defaultInstance;

  @$pb.TagNumber(1)
  $core.String get expiresAt => $_getSZ(0);
  @$pb.TagNumber(1)
  set expiresAt($core.String value) => $_setString(0, value);
  @$pb.TagNumber(1)
  $core.bool hasExpiresAt() => $_has(0);
  @$pb.TagNumber(1)
  void clearExpiresAt() => $_clearField(1);
}

class Me extends $pb.GeneratedMessage {
  factory Me({
    $core.String? requestId,
    Me_User? user,
    Me_Access? access,
    Me_Session? session,
  }) {
    final result = create();
    if (requestId != null) result.requestId = requestId;
    if (user != null) result.user = user;
    if (access != null) result.access = access;
    if (session != null) result.session = session;
    return result;
  }

  Me._();

  factory Me.fromBuffer($core.List<$core.int> data,
          [$pb.ExtensionRegistry registry = $pb.ExtensionRegistry.EMPTY]) =>
      create()..mergeFromBuffer(data, registry);
  factory Me.fromJson($core.String json,
          [$pb.ExtensionRegistry registry = $pb.ExtensionRegistry.EMPTY]) =>
      create()..mergeFromJson(json, registry);

  static final $pb.BuilderInfo _i = $pb.BuilderInfo(
      _omitMessageNames ? '' : 'Me',
      package:
          const $pb.PackageName(_omitMessageNames ? '' : 'stateaction.capture'),
      createEmptyInstance: create)
    ..aOS(1, _omitFieldNames ? '' : 'requestId')
    ..aOM<Me_User>(2, _omitFieldNames ? '' : 'user', subBuilder: Me_User.create)
    ..aOM<Me_Access>(3, _omitFieldNames ? '' : 'access',
        subBuilder: Me_Access.create)
    ..aOM<Me_Session>(4, _omitFieldNames ? '' : 'session',
        subBuilder: Me_Session.create)
    ..hasRequiredFields = false;

  @$core.Deprecated('See https://github.com/google/protobuf.dart/issues/998.')
  Me clone() => deepCopy();
  @$core.Deprecated('See https://github.com/google/protobuf.dart/issues/998.')
  Me copyWith(void Function(Me) updates) =>
      super.copyWith((message) => updates(message as Me)) as Me;

  @$core.override
  $pb.BuilderInfo get info_ => _i;

  @$core.pragma('dart2js:noInline')
  static Me create() => Me._();
  @$core.override
  Me createEmptyInstance() => create();
  @$core.pragma('dart2js:noInline')
  static Me getDefault() =>
      _defaultInstance ??= $pb.GeneratedMessage.$_defaultFor<Me>(create);
  static Me? _defaultInstance;

  @$pb.TagNumber(1)
  $core.String get requestId => $_getSZ(0);
  @$pb.TagNumber(1)
  set requestId($core.String value) => $_setString(0, value);
  @$pb.TagNumber(1)
  $core.bool hasRequestId() => $_has(0);
  @$pb.TagNumber(1)
  void clearRequestId() => $_clearField(1);

  @$pb.TagNumber(2)
  Me_User get user => $_getN(1);
  @$pb.TagNumber(2)
  set user(Me_User value) => $_setField(2, value);
  @$pb.TagNumber(2)
  $core.bool hasUser() => $_has(1);
  @$pb.TagNumber(2)
  void clearUser() => $_clearField(2);
  @$pb.TagNumber(2)
  Me_User ensureUser() => $_ensure(1);

  @$pb.TagNumber(3)
  Me_Access get access => $_getN(2);
  @$pb.TagNumber(3)
  set access(Me_Access value) => $_setField(3, value);
  @$pb.TagNumber(3)
  $core.bool hasAccess() => $_has(2);
  @$pb.TagNumber(3)
  void clearAccess() => $_clearField(3);
  @$pb.TagNumber(3)
  Me_Access ensureAccess() => $_ensure(2);

  @$pb.TagNumber(4)
  Me_Session get session => $_getN(3);
  @$pb.TagNumber(4)
  set session(Me_Session value) => $_setField(4, value);
  @$pb.TagNumber(4)
  $core.bool hasSession() => $_has(3);
  @$pb.TagNumber(4)
  void clearSession() => $_clearField(4);
  @$pb.TagNumber(4)
  Me_Session ensureSession() => $_ensure(3);
}

const $core.bool _omitFieldNames =
    $core.bool.fromEnvironment('protobuf.omit_field_names');
const $core.bool _omitMessageNames =
    $core.bool.fromEnvironment('protobuf.omit_message_names');
