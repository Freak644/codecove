import { useState, useRef, useEffect } from "react";
import { b64, un64 } from "./vault";

// 44 x 44 RGB pixels fit in the gateway's 8 KiB JSON limit. Never send a
// source file, filename, EXIF data or remote URL as a public group avatar.
const edge = 44;
async function thumbnail(file) {
    if (!file.size || file.size > 4194304) throw Error("Choose an image up to 4 MB.");
    const header = new DataView(await file.slice(0, 12).arrayBuffer());
    const png = header.getUint32(0) === 0x89504e47 && header.getUint32(4) === 0x0d0a1a0a;
    const jpeg = header.getUint16(0) === 0xffd8 && header.getUint8(2) === 255;
    const webp = header.getUint32(0) === 0x52494646 && header.getUint32(8) === 0x57454250;
    if (!png && !jpeg && !webp) throw Error("Choose a PNG, JPEG or WebP image.");
    const image = await createImageBitmap(file);
    try {
        const {width, height} = image;
        if (width * height > 16000000) throw Error("Choose a smaller image.");
        const side = Math.min(width, height);
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = edge;
        const ctx = canvas.getContext("2d", {alpha:false});
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(image, (width-side)/2, (height-side)/2, side, side, 0, 0, edge, edge);
        return b64(ctx.getImageData(0,0,edge,edge).data.filter((_,i)=>i%4!==3));
    } finally {
        image.close();
    }
}

export function GroupPicture({pixels}) {
    const ref = useRef(null);
    useEffect(()=>{
        const ctx = ref.current.getContext("2d");
        const rgb = un64(pixels);
        const image = ctx.createImageData(edge,edge);
        for(let i=0,j=0;i<image.data.length;i++) image.data[i] = i%4===3 ? 255 : rgb[j++];
        ctx.putImageData(image,0,0);
    },[pixels]);
    return <canvas ref={ref} width={edge} height={edge} aria-hidden="true"/>;
}

export function GroupPhoto({room,run}) {
    const [error,fail] = useState("");
    const [busy,setBusy] = useState(false);
    const input = useRef(null);
    async function update(event) {
        const file = event.target.files?.[0];
        event.target.value = "";
        if (!file) return;
        fail("");
        setBusy(true);
        try {
            const pixels = await thumbnail(file);
            if (input.current) await run("avatar", pixels);
        } catch (e) {
            fail(e.name === "Error" ? e.message : "Unable to read that image.");
        } finally {
            setBusy(false);
        }
    }
    return <>
        <input ref={input} hidden type="file" aria-label="Group photo" accept="image/png,image/jpeg,image/webp" onChange={update}/>
        <button type="button" disabled={busy} onClick={()=>input.current.click()}>
            {room.avatar_pixels ? "Change group photo" : "Add group photo"}
        </button>
        {room.avatar_pixels && <button type="button" disabled={busy} onClick={()=>run("avatar",null)}>Remove group photo</button>}
        <small>Group photos are visible wherever the group is listed.</small>
        {error && <p role="alert">{error}</p>}
    </>;
}
