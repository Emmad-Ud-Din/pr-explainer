import {describe, it, expect} from 'vitest';
import {createHmac} from 'crypto';
import {verifySignature} from './verify-signature';

const SECRET="test-secret";
const PAYLOAD= '{"action":"opened"}';

function sign (payload:string, secret:string): string{
    return "sha256="+createHmac("sha256",secret).update(payload).digest("hex");
}

describe("verifySignature", ()=>{

    it("accepts a signature made with the correct secret", ()=>{
        expect(verifySignature(PAYLOAD, sign(PAYLOAD,SECRET), SECRET)).toBe(true);
    })

    it("rejects a signature made with the incorrect secret", ()=>{
        expect(verifySignature(PAYLOAD, sign(PAYLOAD, "wrong-secret"), SECRET)).toBe(false);
    })

    it("rejects a payload that was changed after signing", ()=>{
        const signature= sign(PAYLOAD, SECRET);
        const tampered='{"action":"closed"}';

        expect(verifySignature(tampered, signature, SECRET)).toBe(false);
    })

    it("rejects a missing signature",()=>{
        expect(verifySignature(PAYLOAD, null, SECRET)).toBe(false);
    })

    it("rejects a malformed signature",()=>{
        expect(verifySignature(PAYLOAD, "invalid-signature", SECRET)).toBe(false);
    })
})
