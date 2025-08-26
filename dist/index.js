"use strict";
var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const dotenv_1 = __importDefault(require("dotenv"));
dotenv_1.default.config();
const express_1 = __importDefault(require("express"));
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const db_1 = require("./db");
const middleware_1 = require("./middleware");
const db_2 = require("./db");
const config_1 = require("./config");
const utils_1 = require("./utils/utils");
const cors_1 = __importDefault(require("cors"));
const summerize_1 = require("./ai/summerize");
const embedding_1 = require("./ai/embedding");
const extractContent_1 = require("./utils/extractContent");
const app = (0, express_1.default)();
app.use(express_1.default.json());
app.use((0, cors_1.default)());
app.post("/api/v1/signup", (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    // TODO: zod validation , hash the password
    const username = req.body.username;
    const password = req.body.password;
    try {
        yield db_1.userModel.create({
            username: username,
            password: password
        });
        res.json({
            message: "User signed up"
        });
    }
    catch (e) {
        res.status(411).json({
            message: "User already exists"
        });
    }
}));
app.post("/api/v1/signin", (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const username = req.body.username;
    const password = req.body.password;
    const existingUser = yield db_1.userModel.findOne({
        username,
        password
    });
    if (existingUser) {
        const token = jsonwebtoken_1.default.sign({
            id: existingUser._id
        }, config_1.JWT_PASSWORD);
        res.json({
            token
        });
    }
    else {
        res.status(403).json({
            message: "Incorrrect credentials"
        });
    }
}));
app.get("/api/v1/content", middleware_1.userMiddleware, (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const userId = req.userid;
    const content = yield db_2.ContentModel.find({
        userId: userId
    }).populate("userId", "username");
    res.json({
        content
    });
}));
app.delete("/api/v1/content/:id", middleware_1.userMiddleware, (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const contentid = req.params.id;
    yield db_2.ContentModel.deleteOne({
        _id: contentid,
        userId: req.userid
    });
    res.json({ message: "content deleted" });
}));
app.post("/api/v1/content", middleware_1.userMiddleware, (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { link, title, type } = req.body;
    try {
        let text = `${title} - ${link}`;
        if (type === "twitter") {
            const tweetText = yield (0, extractContent_1.extractTwitterContent)(link);
            if (tweetText)
                text = tweetText;
        }
        else if (type === "youtube") {
            const transcript = yield (0, extractContent_1.extractYouTubeTranscript)(link);
            if (transcript)
                text = transcript;
        }
        const content = yield db_2.ContentModel.create({
            link,
            title,
            type,
            text,
            userId: req.userid,
            embedding: [],
        });
        console.log("[/api/v1/content] Created content:", content._id);
        res.status(201).json({
            message: "Content created successfully",
            content,
        });
    }
    catch (error) {
        console.error("[/api/v1/content] Error:", error.message || error);
        res.status(500).json({ message: "Internal server error" });
    }
}));
app.put("/api/v1/content/:id", middleware_1.userMiddleware, (req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
    const contentId = req.params.id;
    const userId = req.userid;
    const updateData = req.body;
    try {
        const updatedContent = yield db_2.ContentModel.findOneAndUpdate({ _id: contentId, userid: userId }, updateData, { new: true });
        if (!updatedContent) {
            res.status(404).json({ message: "Content not found or unauthorized" });
            return; // important to stop further execution
        }
        res.json(updatedContent);
        return; // also important for clarity
    }
    catch (err) {
        console.log(err);
        res.status(500).json({ message: err.message || "Failed to update content" });
        return;
    }
}));
app.post("/api/v1/share", (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const share = req.body.share;
    try {
        if (share) {
            yield db_1.LinkModel.create({
                userId: req.userid,
                hash: (0, utils_1.random)(10)
            });
        }
        else {
            yield db_1.LinkModel.deleteOne({
                userId: req.userid
            });
        }
        res.json({
            message: "Updated shareable Link"
        });
    }
    catch (err) {
        console.error(err);
        res.status(500).json({ success: false, error: 'Internal Server Error' });
    }
}));
app.get("/api/v1/:shareLink", (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const hash = req.params.shareLink;
    const link = yield db_1.LinkModel.findOne({
        hash: hash
    });
    if (!link) {
        res.status(411).json({
            message: "Invalid link"
        });
        return;
    }
    const content = yield db_2.ContentModel.findOne({
        userId: link.userId
    });
    const user = yield db_1.userModel.findOne({
        user: link.userId
    });
    res.json({
        username: user === null || user === void 0 ? void 0 : user.username,
        content: content
    });
}));
app.post("/api/v1/ai/embed", middleware_1.userMiddleware, (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { text } = req.body;
    if (!text) {
        res.status(400).json({ message: "Text is required" });
        return;
    }
    const userContent = yield db_2.ContentModel.find({ userId: req.userid });
    const embedding = (0, embedding_1.keywordMatch)(text, userContent); // or skip if not used
    res.json({ embedding });
}));
app.post("/api/v1/ai/answer", middleware_1.userMiddleware, (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const { query } = req.body;
        if (!query) {
            res.status(400).json({ message: "Query is required" });
            return;
        }
        const allNotes = yield db_2.ContentModel.find({ userId: req.userid }).lean(); // get raw notes
        console.log("[AI] Query:", query);
        console.log("[AI] Total notes:", allNotes.length);
        console.log("[AI] Sample note:", allNotes[0]);
        const relevantNotes = (0, embedding_1.keywordMatch)(query, allNotes); // ✅ Now safe to use
        console.log("[AI] Matched note titles:", relevantNotes.map(n => n.title));
        // Filter for completeness before passing to summarizer
        const cleanNotes = relevantNotes.filter(n => [n.title, n.link, n.text, n.type].every(field => typeof field === "string" && field.trim().length > 0));
        if (!cleanNotes.length) {
            res.status(200).json({
                answer: "I couldn't find any relevant notes for your query.",
                sources: [],
            });
            return;
        }
        const answer = yield (0, summerize_1.summarizeNotes)(query, cleanNotes);
        res.json({ answer, sources: cleanNotes });
    }
    catch (err) {
        console.error("[/api/v1/ai/answer] Error:", err);
        res.status(500).json({ message: "AI processing failed" });
    }
}));
app.listen(3000);
