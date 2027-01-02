import { motion as Motion, useReducedMotion } from "framer-motion";
import Tagline from "./Tagline";
import "@fontsource-variable/outfit";
import "./auth.css";

export default function AccountPanel({ stage, children, step }) {
    const reduced = useReducedMotion();
    return (
        <main className="auth-shell my-scroll-visible bg-skin-bg text-skin-text">
            <Tagline stage={stage} />
            <section className="auth-stage">
                <div className="auth-scene">
                    <Motion.div
                        key={step}
                        initial={reduced ? false : { opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.26 }}
                    >
                        {children}
                    </Motion.div>
                </div>
            </section>
        </main>
    );
}
