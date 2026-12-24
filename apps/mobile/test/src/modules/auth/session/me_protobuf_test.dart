import "package:flutter_test/flutter_test.dart";
import "package:stateaction_contracts/stateaction_contracts.dart";
import "package:stateaction_collector/src/modules/auth/session/server_identity.dart";

Me _me() => Me(
  requestId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  user: Me_User(id: "opaque:user_1", email: "user@example.test", name: ""),
  access: Me_Access(status: "pending"),
  session: Me_Session(expiresAt: "2030-01-01T00:00:00Z"),
);

void main() {
  test("protobuf distinguishes an empty display name from a missing name", () {
    final me = _me();
    final identity = ServerIdentity.fromProtobuf(me.writeToBuffer());
    expect(identity.name, "");
    expect(identity.status, AccessStatus.pending);
    expect(identity.roles, isEmpty);
    me.user.clearName();
    expect(
      () => ServerIdentity.fromProtobuf(me.writeToBuffer()),
      throwsFormatException,
    );
  });

  test(
    "protobuf retains active access, role ordering and required expiry checks",
    () {
      final me = _me()
        ..access = Me_Access(
          status: "active",
          roles: ["collector", "customer"],
        );
      expect(
        ServerIdentity.fromProtobuf(me.writeToBuffer()).canCollect,
        isTrue,
      );
      me.access.roles.setAll(0, ["customer", "collector"]);
      expect(
        () => ServerIdentity.fromProtobuf(me.writeToBuffer()),
        throwsFormatException,
      );
      me.access.roles.setAll(0, ["collector", "customer"]);
      me.clearSession();
      expect(
        () => ServerIdentity.fromProtobuf(me.writeToBuffer()),
        throwsFormatException,
      );
    },
  );
}
