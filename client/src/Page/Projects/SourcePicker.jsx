import { FilePlus2, FolderPlus } from "lucide-react";
export function ZipExample({ open = false }) {
    return <details className="pj-zip-guide" open={open}><summary>Expected ZIP structure</summary>
        <pre className="my-scroll-x">{["my-project.zip", "├── README.md", "└── src/", "    ├── myApp.jsx", "    └── Page/", "        └── promulgation.jsx"].join("\n")}</pre>
        <small>Use ordinary folders and files inside one ZIP. An archive inside a folder or ZIP stops the import.</small>
    </details>;
}
export default function SourcePicker({ onChoose }) {
    function pick(event, root) {
        const files = Array.from(event.target.files);
        event.target.value = "";
        if (files.length) onChoose(files, root);
    }
    return <><div className="pj-file-pickers"><label className="pj-pick"><FilePlus2 size={16} /> Add files or ZIP
        <input type="file" multiple onChange={e => pick(e, false)} /></label>
        <label className="pj-pick"><FolderPlus size={16} /> Add folder<input type="file" webkitdirectory="" multiple onChange={e => pick(e, false)} /></label>
        <label className="pj-pick"><FolderPlus size={16} /> Import project root<input type="file" webkitdirectory="" multiple onChange={e => pick(e, true)} /></label></div>
        <small>ZIPs are extracted in your browser. Only individual files are uploaded. Add folder keeps its name. Import project root uses the contents of the selected folder.</small></>;
}
