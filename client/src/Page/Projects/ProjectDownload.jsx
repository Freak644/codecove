import { debounceClick } from "../../utils/debounceFun.js";
import { useEffect, useRef, useState } from "react";
import { Download } from "lucide-react";
import axios from "axios";
import { toast } from "react-toastify";

export default function ProjectDownload({ project }) {
    const active = useRef(null);
    const [busy, setBusy] = useState(false);
    useEffect(() => () => active.current?.abort(), []);
    async function download() {
        if (active.current) return;
        const controller = new AbortController();
        active.current = controller;
        setBusy(true);
        try {
            const { default: JSZip } = await import("jszip");
            const archive = new JSZip();
            // Bound concurrent source reads even for the largest supported manifest.
            const queue = project.files.values();
            async function fill() {
                for (const file of queue) {
                    const { data } = await axios.get("/myServer/projects/" + project.post_id + "/file", {
                        params: { path: file.path, download: "1" }, responseType: "arraybuffer", signal: controller.signal
                    });
                    archive.file(file.path, data);
                }
            }
            await Promise.all([fill(), fill(), fill()]);
            const blob = await archive.generateAsync({ type: "blob" });
            if (controller.signal.aborted) return;
            const url = URL.createObjectURL(blob), anchor = document.createElement("a");
            anchor.href = url; anchor.download = (project.title.replace(/[^\p{L}\p{N}._-]+/gu, "-") || "project") + ".zip";
            anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 30000);
        } catch (error) {
            if (!controller.signal.aborted) toast.error("Could not download the project. Try again.");
        } finally {
            controller.abort(); active.current = null; setBusy(false);
        }
    }
    if (project.github_repo) return <a className="pd-download" href={"https://github.com/" + project.github_repo + "/archive/HEAD.zip"}><Download size={15} />Download ZIP</a>;
    if (!project.files.length) return null;
    return <button className="pd-download" disabled={busy} onClick={debounceClick("project:download:" + project.post_id, download)}><Download size={15} />{busy ? "Preparing ZIP…" : "Download ZIP"}</button>;
}
