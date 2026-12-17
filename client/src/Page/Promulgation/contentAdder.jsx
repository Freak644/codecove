import { Content, DeleteForever } from "../../utils/SVG/menuSVG";
import DragDropBox from "./dropBox.jsx";
import { CodeBlock, LinkIcon, PenCileIcon, PollIcon } from "../../utils/SVG/TODOsvg";
import { usePostStore } from "../../lib/basicUserinfo.js";
import { toast } from "react-toastify";

export default function ContentAdder () {
    const image_url = usePostStore(stat=> stat.postOBJ.images_url) || [] ;
    const uploadingAttachments = usePostStore(state => state.postOBJ.uploadingAttachments);
    const {setPostOBJ} = usePostStore();

    const replaceFile = (index) => {
        let inpCon = document.createElement("input");
        inpCon.type= "file";
        inpCon.accept = "image/*";
        inpCon.multiple = false;

        const allowTypes = ["png", "jpeg", "jpg", "webp"]

        inpCon.addEventListener("change", (e)=> {
            const file = e.target.files?.[0];
            if (!file) return;
            
            const ext = file.type.split("/")[1]?.toLowerCase();

            if (!allowTypes.includes(ext)) {
            toast.error(`${file.name}: Unsupported file type`);
            return;
            }

            if (file.size > 3 * 1024 * 1024) {
            toast.error(`${file.name}: File size exceeds 3MB limit`);
            return;
            }
            const validFileObj = {
                file,
                preview: URL.createObjectURL(file),
                process:0,
                Upload:false,
                uploading:false
            } 
            let tempImageArray = [...image_url];
            tempImageArray[index] = validFileObj;
            setPostOBJ({images_url: tempImageArray});
        });

        inpCon.click();
    }

    const deleteImage =  (index) => {

        let newArray = image_url.filter((_,i)=> i !== index);
       
       setPostOBJ({images_url: newArray});
    }

    

    return(
        <div className="rounded-lg gap-2 border border-skin-edge bg-skin-bg/40 p-2.5! w-full flex items-center flex-col!">
            <div className="w-full">
                <p className="porUserInfo w-full flex items-start flex-row text-skin-text font-bold gap-2.5">
                    <Content className="text-green-500"/> Add Content
                </p>
                <p className="w-full flex items-start flex-row text-skin-ptext/80 text-sm font-light gap-2.5">
                    Attach images. Add links or code in the Markdown editor.
                </p>
            </div>
            <div className="w-full flex-wrap adderBoxContainer">
                <div className="adderBox HoverMe">
                    <DragDropBox/>
                </div>
                <div className="adderBox HoverMe" onClick={()=>{
                    if (postType !== "project") {
                        toast.info("File's are only allow for Projects")
                    }
                }}>
                    <div className="codeIconw"><CodeBlock  className="codeIcons"/> <p>Code</p></div>
                    <p>Add code snippet with highlight</p>
                </div>
                {/* <div className="adderBox HoverMe">
                    <div className="LikeIcon"><LinkIcon /> <p>Link</p></div>
                    <p>Share external resource</p>
                </div> */}
                <div className="adderBox HoverMe">
                    <div className="pollIcon"><PollIcon /> <p>Poll</p></div>
                    <p>Ask community opinion</p>
                </div>
            </div>
                       
            <div className="my-scroll flex min-h-16 max-h-64 w-full flex-wrap items-center gap-2 rounded-lg border border-gray-900 p-1.5">
                {   
                    image_url.length !== 0 ? image_url.map((imgFile,index)=>(
                        <div key={imgFile.preview} className="flex shrink-0 flex-col items-center rounded-lg border border-skin-edge">
                            <div className="relative">
                                <img className="h-16 w-24 rounded-t-lg object-contain" src={imgFile.preview} title={imgFile.file.name} alt={imgFile.file.name} />
                                {uploadingAttachments?.includes(imgFile) && (
                                    <div role="status" className="absolute inset-0 flex flex-col items-center justify-center gap-1 rounded-t-lg bg-skin-bg/75 text-xs text-skin-text">
                                        <span aria-hidden="true" className="size-5 rounded-full border-2 border-white/30 border-t-white motion-safe:animate-spin" />
                                        <span>Uploading<span className="sr-only"> {imgFile.file.name}</span>…</span>
                                    </div>
                                )}
                            </div>
                            <div className="flex w-full text-skin-text">
                                <button type="button" className="dybtn grid min-h-11 flex-1 place-items-center" aria-label={`Replace ${imgFile.file.name}`} onClick={()=>replaceFile(index)}><PenCileIcon /></button>
                                <button type="button" className="dybtn grid min-h-11 flex-1 place-items-center" aria-label={`Remove ${imgFile.file.name}`} onClick={()=>deleteImage(index)}><DeleteForever /></button>
                            </div>
                        </div>
                    )) :
                            <p title="Add something to see the preview" className="mx-auto text-center text-skin-ptext/80">Nothing there to preview</p> 
                }

            </div>
        </div>
    )
}
