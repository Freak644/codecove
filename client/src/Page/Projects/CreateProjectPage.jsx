import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ChevronRight, Code2, Eye } from "lucide-react";
import ProjectPublisher from "./ProjectPublisher";

const compactLayout = "(max-width: 1025px)";

export default function CreateProjectPage() {
    const navigate = useNavigate();
    const previewDialog = useRef(null);
    const [compact, setCompact] = useState(() => window.matchMedia(compactLayout).matches);

    useEffect(() => {
        const media = window.matchMedia(compactLayout);
        const update = () => setCompact(media.matches);
        media.addEventListener("change", update);
        return () => media.removeEventListener("change", update);
    }, []);

    function showPreview() {
        const dialog = previewDialog.current;
        dialog.showModal();
        dialog.scrollTop = 0;
    }

    return <main className="pj-create-page my-scroll bg-skin-bg text-skin-text">
        <nav className="pj-breadcrumb" aria-label="Breadcrumb"><Link to="/Explore?type=project">Projects</Link><ChevronRight size={14} />Create Project</nav>
        <header className="pj-create-title">
            <span><Code2 size={32} /></span>
            <div><h1>Create Project</h1>
                <p>Publish your project, share your work, and get feedback from the community.</p>
            </div>
            {compact && <button type="button" className="pj-preview-toggle" aria-haspopup="dialog" onClick={showPreview}>
                <Eye size={18} /> Preview
            </button>}
        </header>
        <ProjectPublisher previewDialog={compact ? previewDialog : null} onExit={() => navigate("/Explore?type=project")} exitLabel="Discard" />
    </main>;
}
