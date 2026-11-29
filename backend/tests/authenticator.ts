// Software test authenticator only. Production never constructs binary credentials.
import {
  createHash,
  generateKeyPairSync,
  randomBytes,
  sign,
} from "node:crypto";
import { encodeCBOR, type CBORType } from "@levischuck/tiny-cbor";
import type {
  AuthenticationResponseJSON,
  RegistrationResponseJSON,
} from "@simplewebauthn/server";
const encoder = { encode: encodeCBOR };
const hash = (data: string | Buffer) =>
  createHash("sha256").update(data).digest();
export class TestCard {
  id = randomBytes(32).toString("base64url");
  keys = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  registration(
    challenge: string,
    origin = "http://localhost:5173",
    protection = 1,
  ): RegistrationResponseJSON {
    const jwk = this.keys.publicKey.export({ format: "jwk" });
    const publicKey = encoder.encode(
      new Map<number, CBORType>([
        [1, 2],
        [3, -7],
        [-1, 1],
        [-2, Buffer.from(jwk.x!, "base64url")],
        [-3, Buffer.from(jwk.y!, "base64url")],
      ]),
    );
    const credentialId = Buffer.from(this.id, "base64url");
    const length = Buffer.alloc(2);
    length.writeUInt16BE(credentialId.length);
    const authData = Buffer.concat([
      hash("localhost"),
      Buffer.from([0xc1]),
      Buffer.alloc(4),
      Buffer.alloc(16),
      length,
      credentialId,
      publicKey,
      encoder.encode(new Map<string, CBORType>([["credProtect", protection]])),
    ]);
    const attestation = encoder.encode(
      new Map<string, CBORType>([
        ["fmt", "none"],
        ["attStmt", new Map()],
        ["authData", authData],
      ]),
    );
    return {
      id: this.id,
      rawId: this.id,
      type: "public-key",
      authenticatorAttachment: "cross-platform",
      clientExtensionResults: { credProps: { rk: true } },
      response: {
        clientDataJSON: Buffer.from(
          JSON.stringify({
            type: "webauthn.create",
            challenge,
            origin,
            crossOrigin: false,
          }),
        ).toString("base64url"),
        attestationObject: Buffer.from(attestation).toString("base64url"),
        transports: ["nfc"],
      },
    };
  }
  assertion(
    challenge: string,
    handle: string,
    options: {
      origin?: string;
      rpID?: string;
      counter?: number;
      flags?: number;
      invalidSignature?: boolean;
    } = {},
  ): AuthenticationResponseJSON {
    const clientData = Buffer.from(
      JSON.stringify({
        type: "webauthn.get",
        challenge,
        origin: options.origin ?? "http://localhost:5173",
        crossOrigin: false,
      }),
    );
    const counter = Buffer.alloc(4);
    counter.writeUInt32BE(options.counter ?? 1);
    const authData = Buffer.concat([
      hash(options.rpID ?? "localhost"),
      Buffer.from([options.flags ?? 1]),
      counter,
    ]);
    const signature = sign(
      "sha256",
      Buffer.concat([authData, hash(clientData)]),
      this.keys.privateKey,
    );
    if (options.invalidSignature) signature[signature.length - 1]! ^= 1;
    return {
      id: this.id,
      rawId: this.id,
      type: "public-key",
      authenticatorAttachment: "cross-platform",
      clientExtensionResults: {},
      response: {
        clientDataJSON: clientData.toString("base64url"),
        authenticatorData: authData.toString("base64url"),
        signature: signature.toString("base64url"),
        userHandle: handle,
      },
    };
  }
}
