import { describe, expect, it } from "vitest";
import * as protocol from "../src/index.js";
import type {
  AgreementKeypair,
  Cause,
  CdpCookie,
  ClientMessage,
  CookieAttributes,
  CookieIdentity,
  CookiePlain,
  CookieRecordWire,
  DeviceActivityDoc,
  DeviceKeypair,
  DeviceKind,
  DevicePresence,
  DeviceTokenClaims,
  DeviceWorkspaceDoc,
  DurableTabSession,
  EgressPolicy,
  ElectronCookie,
  ElectronCookieSetDetails,
  Hlc,
  HostedCheckoutRule,
  HubErrorCode,
  KeyWrapper,
  KeyWrapperKind,
  LwwRegister,
  OriginPolicy,
  PlaywrightSetCookie,
  PortableCookie,
  PublishRejection,
  SameSite,
  ServerMessage,
  SettingsDoc,
  SignableRecordFields,
  SpaceDoc,
  SpaceKeys,
  VersionToken,
  WorkspaceDoc,
  WorkspaceRecordWire,
  WorkspaceSettings,
  WorkspaceSettingsDoc,
} from "../src/index.js";

describe("root export surface (§2)", () => {
  it("pins the §2 constants", () => {
    expect(protocol.ORIGIN_LEASE_TTL_MS).toBe(60_000);
    expect(protocol.MAX_LEASE_TTL_MS).toBe(300_000);
    expect(protocol.EXCLUSIVE_LEASE_TTL_MS).toBe(120_000);
    expect(protocol.LEASE_RENEW_INTERVAL_MS).toBe(40_000);
    expect(protocol.TOMBSTONE_RETENTION_MS).toBe(30 * 24 * 60 * 60 * 1000);
    expect(protocol.MAX_MUTATIONS_PER_ORIGIN_PER_MINUTE).toBe(120);
    expect(protocol.REVOCATION_PROPAGATION_MS).toBe(60_000);
    expect(protocol.DEVICE_TOKEN_TTL_SECONDS).toBe(600);
    expect(protocol.MAX_DECLARED_SPACES).toBe(64);
  });

  it("exposes the consumer-facing types (compile-time check)", () => {
    // Referencing each type keeps the import list honest under `tsc --noEmit`.
    type Consumed = [
      AgreementKeypair,
      Cause,
      CdpCookie,
      ClientMessage,
      CookieAttributes,
      CookieIdentity,
      CookiePlain,
      CookieRecordWire,
      DeviceActivityDoc,
      DeviceKeypair,
      DeviceKind,
      DevicePresence,
      DeviceTokenClaims,
      DeviceWorkspaceDoc,
      DurableTabSession,
      EgressPolicy,
      ElectronCookie,
      ElectronCookieSetDetails,
      Hlc,
      HostedCheckoutRule,
      HubErrorCode,
      KeyWrapper,
      KeyWrapperKind,
      LwwRegister<unknown>,
      OriginPolicy,
      PlaywrightSetCookie,
      PortableCookie,
      PublishRejection,
      SameSite,
      ServerMessage,
      SettingsDoc,
      SignableRecordFields,
      SpaceDoc,
      SpaceKeys,
      VersionToken,
      WorkspaceDoc,
      WorkspaceRecordWire,
      WorkspaceSettings,
      WorkspaceSettingsDoc,
    ];
    const witness: Consumed | null = null;
    expect(witness).toBeNull();
  });
});
