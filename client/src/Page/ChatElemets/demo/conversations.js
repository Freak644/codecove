import squad from "../assets/dev-squad.webp";
import sarah from "../assets/sarah.webp";
import alex from "../assets/alex.webp";
import ethan from "../assets/ethan.webp";
import sam from "../assets/sam.webp";
import luna from "../assets/luna.webp";
import preview from "../assets/dashboard-preview.webp";

export const people = {
    alex: { name: "Alex", avatar: alex }, sarah: { name: "Sarah", avatar: sarah },
    ethan: { name: "Ethan Hunt", avatar: ethan }, sam: { name: "CodeWithSam", avatar: sam },
    luna: { name: "Luna", avatar: luna }, me: { name: "You" },
};
const plan = {
    name: "release-plan.md", type: "Markdown", text:
        "# v2.1 Release Plan\n\n- Review the responsive dashboard.\n- Verify the staging build.\n- Finish the release review by Friday.\n",
};
const design = { name: "dashboard-preview.webp", type: "Image", url: preview };

export const rooms = [
    { id: "squad", name: "Dev Squad", avatar: squad, tab: "General", group: true, online: 4, unread: 3,
        summary: "The build room for developers and designers shipping the next release together.",
        members: ["alex", "sarah", "ethan", "sam", "me"], tags: ["development", "ui-ux", "opensource"],
        pin: "v2.1 Release Plan · Final review by Friday", files: [plan, design],
        messages: [
            { id: "plan", who: "alex", time: "10:24 AM", text: "Let’s ship this update 🚀", file: plan, reactions: [["🚀", 5], ["💜", 3]] },
            { id: "design", who: "sarah", time: "10:41 AM", text: "The new dashboard is ready. Just finished the responsive pass.", file: design, reactions: [["🔥", 4]] },
            { id: "review", who: "me", time: "11:02 AM", text: "Looks great! Ready for review 👀" },
            { id: "staging", who: "ethan", time: "11:05 AM", text: "Final checks are in. Pushing to staging in 10 minutes." },
        ] },
    { id: "sarah", name: "Sarah", avatar: sarah, tab: "Primary", online: 1, unread: 1,
        summary: "Product designer working on the new dashboard.", members: ["sarah", "me"],
        messages: [{ id: "s1", who: "sarah", time: "10:48 AM", text: "That looks perfect 💜" }] },
    { id: "ethan", name: "Ethan Hunt", avatar: ethan, tab: "Primary", online: 1,
        summary: "Frontend developer and release reviewer.", members: ["ethan", "me"],
        messages: [{ id: "e1", who: "ethan", time: "10:23 AM", text: "Can you review the PR?" }] },
    { id: "design", name: "Design Team", tab: "General", group: true, online: 2, unread: 2,
        summary: "Design critiques, small experiments, and interface work in progress.", members: ["luna", "sarah", "me"], tags: ["design", "feedback"],
        messages: [{ id: "d1", who: "luna", time: "9:56 AM", text: "Updated the UI draft with the new color palette." }] },
    { id: "sam", name: "CodeWithSam", avatar: sam, tab: "Requests", members: ["sam", "me"],
        summary: "Backend engineer building the API toolkit.",
        messages: [{ id: "sam1", who: "sam", time: "9:30 AM", text: "Hey! Want to collaborate on the API docs?" }] },
    { id: "luna", name: "Luna", avatar: luna, tab: "Primary", members: ["luna", "me"],
        summary: "Designer and weekend open-source contributor.",
        messages: [{ id: "l1", who: "luna", time: "8:15 AM", text: "Are we still on for tomorrow?" }] },
];
