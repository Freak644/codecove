import { useEffect, useRef, useState } from "react";
import { Check, ImagePlus, SlidersHorizontal, X } from "lucide-react";
import { defaultWallpaper, prepareWallpaper, presets, saveWallpaper } from "./wallpaper";

export function WallpaperLayer({ value }) {
    const style = { filter: `blur(${value.blur}px)` };
    if (value.image) style.backgroundImage = `url("${value.image}")`;
    return <div aria-hidden="true" className={`ch-wallpaper ch-${value.preset}`} style={style} />;
}

export default function WallpaperDialog({ current, onClose, onSave }) {
    const dialog = useRef(null);
    const picker = useRef(null);
    const [draft, setDraft] = useState(current);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    useEffect(() => {
        const node = dialog.current;
        node.showModal();
        return () => node.close();
    }, []);
    async function chooseFile(event) {
        const file = event.target.files?.[0];
        event.target.value = "";
        if (!file) return;
        setBusy(true);
        setError("");
        try {
            const image = await prepareWallpaper(file);
            setDraft(previous => ({ ...previous, image }));
        } catch (cause) {
            setError(cause.message.startsWith("Choose") ? cause.message : "This image could not be opened.");
        } finally { setBusy(false); }
    }
    function apply() {
        try {
            saveWallpaper(draft);
            onSave(draft);
        } catch {
            setError("Browser storage is unavailable or full. Try a smaller image or a preset.");
        }
    }
    return <dialog ref={dialog} className="ch-dialog text-skin-text my-scroll-visible" aria-labelledby="ch-wall-title" onCancel={onClose}>
        <header><div><SlidersHorizontal size={18}/><h2 id="ch-wall-title">Chat background</h2></div>
            <button className="ch-icon" aria-label="Close background settings" onClick={onClose}><X/></button></header>
        <div className="ch-preview"><WallpaperLayer value={draft}/><span>Wallpaper preview</span></div>
        <div className="ch-presets">{Object.entries(presets).map(([id, label]) =>
            <button key={id} disabled={busy} aria-pressed={!draft.image && draft.preset === id}
                onClick={() => setDraft(d => ({ ...d, preset: id, image: "" }))}>
                <i className={`ch-${id}`}/>{label}{!draft.image && draft.preset === id && <Check size={13}/>}</button>)}</div>
        <input hidden type="file" ref={picker} accept="image/png,image/jpeg,image/webp" onChange={chooseFile}/>
        <button className="ch-upload" disabled={busy} onClick={() => picker.current.click()}><ImagePlus size={17}/>{busy ? "Opening image…" : "Choose image from device"}</button>
        <label className="ch-blur">Wallpaper blur <output>{draft.blur} px</output>
            <input type="range" min="0" max="24" value={draft.blur} onChange={e => setDraft(d => ({ ...d, blur: Number(e.target.value) }))}/></label>
        <small>Saved in this browser for all your chats.</small>
        {error && <p role="alert">{error}</p>}
        <footer><button disabled={busy} onClick={() => setDraft(defaultWallpaper)}>Reset</button>
            <button className="ch-primary" disabled={busy} onClick={apply}>Apply background</button></footer>
    </dialog>;
}
