
import { useNavigate } from "react-router-dom";
import { BugIcon, CodeBlockI, Content, FileSvg, FireMoji, MomentIcon, SettingOt } from "../../utils/SVG/menuSVG";
import { CommitIcon } from "../../utils/SVG/SVG";
import { ImageIcon, LevelMode, PollIcon } from "../../utils/SVG/TODOsvg";
import { usePostStore } from "../../lib/basicUserinfo";

export default function PostSetting () {
    const navigate = useNavigate();
    const post_moment = usePostStore(stat=>stat.postOBJ.post_moment) || "";
    const postType = usePostStore(stat=>stat.postOBJ.postType) || "";
    const moderationLevel = usePostStore(stat=> stat.postOBJ.moderationLevel) || 0;
    const {setPostOBJ} = usePostStore();
    const postTypeOptions = [
    { id: 'moment',  Icon: FireMoji, heading: 'Moment',   dis: 'Share a quick Tip'      },
    { id: 'project', Icon: CodeBlockI, heading: 'Project', dis: 'Showcase your work', path: '/projects/new' },
    { id: 'article', Icon: FileSvg, heading: 'Article', dis: 'Long form content', path: '/Articles/new' },
    ];
    const momentTypeOptions = [
    { id: 'memes',   Icon: MomentIcon, heading: 'Dev memes',    dis: 'Programmers Joke and relatable' },
    { id: 'miniblog',Icon: PollIcon,   heading: 'Mini Blog',    dis: 'Short form content'                     },
    { id: 'wip',     Icon: CommitIcon, heading: 'WIP Showcase', dis: 'Share work in progress'                 },
    { id: 'til', Icon: ImageIcon, heading: 'Today I Learned', dis: 'Share something you learned' },
    { id: 'bugs', Icon: BugIcon, heading: 'Bugs', dis: 'Ask for help and accept a solution' },
    ];
    const moderationOptions = [
        {
            id: 0,
            heading: '🟢 Relaxed',
            dis: 'Only extreme abuse is hidden with ****',
            title: 'Only the most severe abusive words, slurs and threats are hidden with ****. Everything else, including links and spam, is allowed.',
        },
        {
            id: 1,
            heading: '🔵 Balanced',
            dis: 'Hides severe words, blocks spam and links',
            title: 'Severe abusive words are hidden with ****. Comments containing spam, scams or links are rejected.',
        },
        {
            id: 2,
            heading: '🟡 Strict',
            dis: 'Hides abuse, blocks violence, spam and links',
            title: 'Abusive and profane words are hidden with ****. Comments with serious violence, spam or links are rejected. Mild violence is allowed.',
        },
        {
            id: 3,
            heading: '🟠 Clean',
            dis: 'Hides every flagged word, blocks spam and links',
            title: 'Even mild insults, swearing and violent words are hidden with ****. Comments with spam, scams or links are rejected.',
        },
        {
            id: 4,
            heading: '🔴 Lockdown',
            dis: 'Rejects any comment with a flagged word',
            title: 'Strictest setting. Nothing is masked: any comment containing a flagged word, link or spam is rejected.',
        },
    ];
    
    const handleChange =  (clickedLi, section) => {
        setPostOBJ({[section]:clickedLi})
    }

    


    return(
        <div className="text-skin-text">
            <div className="headingDiv h-auto!">
                <SettingOt className="text-lg"/> Post Settings
            </div>
            <div className="create-post-options rounded-lg border border-gray-900 bg-blue-950/10 p-2">
                <div className="bottomDiv w-full">
                    <p className="w-full  flex item-center justify-start gap-1"> <Content/> Post Type</p>
                    
                    <ul className="">
                        {
                            postTypeOptions.map(option=>(
                                <li key={option.id} className={postType === option.id ? "active":""}
                                    onClick={() => option.path ? navigate(option.path, {replace:true}) : handleChange(option.id, "postType")}>
                                    <option.Icon/>
                                    <div className="textHolder">
                                        <p>{option.heading}</p>
                                        <p className="spanBox">{option.dis}</p>
                                    </div>
                                </li>
                            ))
                        }           
                    </ul>
                </div>
                {postType === "moment" && <div className="bottomDiv w-full">
                    <p className="w-full flex item-center justify-start gap-1"><FireMoji/> Moments</p>
                    
                    <ul className="">
                        {
                            momentTypeOptions.map(option=>(
                                <li key={option.id} onClick={()=>handleChange(option.id, "post_moment")} className={post_moment === option.id ? "active":""}>
                                    <option.Icon/>
                                    <div className="textHolder">
                                        <p>{option.heading}</p>
                                        <p className="spanBox">{option.dis}</p>
                                    </div>
                                </li>
                            ))
                        }    
                        
                    </ul>
                </div>}
                <div className="bottomDiv w-full">
                    <p className="w-full flex item-center justify-start gap-1"> <LevelMode/> Comment Moderation</p>

                        <ul className="border-0!">
                            {
                                moderationOptions.map(obj=>(
                                    <li key={obj.id} onClick={()=>handleChange(obj.id, "moderationLevel")} className={moderationLevel === obj.id ? "active":""} title={obj.title}>
                                        <div className="textHolder">
                                            <p>{obj.heading}</p>
                                            <p className="spanBox text-[8px]">{obj.dis}</p>
                                        </div>
                                    </li>
                                ))
                            }
                        </ul>
                </div>
                
            </div>
        </div>
    )
}
