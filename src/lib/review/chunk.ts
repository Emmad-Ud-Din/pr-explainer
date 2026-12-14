import type { FilePatch } from "./diff";

//split's one file's patch into pieces of at most maxChars
//reapeating the file's "diff --git" header on every piece

export function splitLargePatch(patch:string, maxChars:number):string[]{
    const [header, ...lines]=patch.split("\n");
    const pieces : string[]= [];
    let current = header;

    for(const line of lines){
        //adding this line would make the piece too big: close it and start a new one
        if(current.length+1+line.length>maxChars && current !==header){
            pieces.push(current);
            current=header;
        }
        current+="\n"+line;
    }
    pieces.push(current);

    return pieces;
}

//groups file patches into chunks of at most maxChars each, keeping files whole when they fit 
export function chunkPatches(patches:FilePatch[], maxChars:number):string[]{
    //small files stay whole; a file that is too big is cut into pieces first
    const pieces = patches.flatMap((p)=>
    p.patch.length <= maxChars ? [p.patch] : splitLargePatch(p.patch,maxChars));
    const chunks : string[]=[];
    let current = "";

    for(const piece of pieces){
        //this piece does not fit in the current chunk; close it
        if(current!=="" && current.length+1+piece.length>maxChars){
            chunks.push(current);
            current="";
        }
        current = current===""?piece:current+"\n"+piece;
    }
    if(current!==""){
        chunks.push(current);
    }

    return chunks;
}
