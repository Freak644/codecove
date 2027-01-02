import { useEffect, useRef } from "react";
import { SquareTerminal, MousePointer2 } from "lucide-react";
import { motion as Motion, useReducedMotion, useSpring } from "framer-motion";


const lines = {
    recover:["Find your way", "back.", "Recover access to your projects and conversations."],
    merge:["Two logins.", "One space.", "Connect your sign-in methods and keep your existing EchoNexy profile."],
    guardian:["A safer", "start.", "Review a request to join the EchoNexy developer community."],
    login:["Let your ideas", "echo.", "Share your work, discover new perspectives, and connect with developers who think like you."],
    signup:["Every Idea deserves an", "Echo", "Share your projects and meet other developers."],
    finish:["Think. Build.", "Belong.", "Share your projects and meet other developers."]
};

function ParticleWord({word, reduced}) {
    const ref = useRef(null);
    const drift = useSpring(0, { stiffness:130, damping:16 });
    function moveTrail(event) {
        if (reduced) return;
        const bounds = event.currentTarget.getBoundingClientRect();
        drift.set((event.clientY - bounds.top - bounds.height/2)*.24);
    }
    useEffect(() => {
        const canvas = ref.current;
        if (reduced || !canvas?.getContext("2d")) return;
        let animation;
        let Particle;
        let requested = false;
        let active = true;
        function render() {
            animation?.destroy();
            const width = canvas.clientWidth;
            if (!active || !width) return;
            if (!requested) {
                requested = true;
                import("canvas-text-particle").then(({ParticleText}) => {
                    if (!active) return;
                    Particle = ParticleText;
                    render();
                }).catch(() => { /* Keep the static word. */ });
            }
            if (!Particle) return;
            canvas.width = width;
            canvas.height = canvas.clientHeight;
            const size = Math.floor(width / (word === "Belong." ? 3.85 : 2.95));
            animation = new Particle(canvas, {
                text:word, color:getComputedStyle(canvas).color, fontSize:size,
                gap:3, repelRadius:size*.35, spread:.65,
                friction:.86, returnSpeed:.085
            }).mount();
            canvas.dataset.ready = "true";
        }
        const observer = new ResizeObserver(render);
        observer.observe(canvas);
        return () => {
            active = false;
            observer.disconnect();
            animation?.destroy();
        };
    },[word,reduced]);
    return <span className="auth-particles" onPointerMove={moveTrail} onPointerLeave={()=>drift.set(0)}>
        {!reduced && <canvas ref={ref} aria-hidden="true"/>}
        <span>{word}</span>
        <Motion.svg style={{y:drift}} aria-hidden="true" viewBox="0 0 320 300" preserveAspectRatio="none">
            {[-130,-84,-47,-24,29,61,109].map((dy,i)=>
                <path key={dy} d={`M0 ${145+i*4} Q130 ${150+dy*.12} 330 ${150+dy}`}
                    stroke="currentColor" fill="none" strokeLinecap="round" strokeWidth={2+i%3*.45}
                    strokeDasharray={`0 ${8+i%4*2}`} opacity={.4+i%3*.2}/>)}
        </Motion.svg>
    </span>;
}

export default function Tagline({stage}) {
    const [headline,word,copy] = lines[stage];
    const reduced = useReducedMotion();
    return <aside className="auth-hero">
        <div className="auth-brand"><SquareTerminal/>EchoNexy</div>
        <Motion.div className="auth-story" key={stage} initial={false}
            animate={{opacity:1,y:0}} transition={{duration:.4}}>
            <p className="auth-headline">{headline} <ParticleWord word={word} reduced={reduced}/></p>
            <p>{copy}</p>
        </Motion.div>
        {!reduced && <div className="auth-hint"><MousePointer2/>Move your cursor to explore</div>}
    </aside>;
}
