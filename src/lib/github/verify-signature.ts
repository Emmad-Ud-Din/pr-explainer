import {createHmac, timingSafeEqual} from 'node:crypto';

export function verifySignature(payload:string, signature:string |null, secret:string): boolean{
    if(!signature){
        return false;
    }

    const expected = "sha256="+createHmac("sha256", secret).update(payload).digest("hex");


    const received= Buffer.from(signature);
    const wanted= Buffer.from(expected);

    if(received.length !== wanted.length){
        return false;
    }

    return timingSafeEqual(received, wanted);
}
