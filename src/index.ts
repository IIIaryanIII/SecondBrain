import dotenv from "dotenv";
dotenv.config();

import express, { json, Request, Response, NextFunction } from "express";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import { LinkModel, userModel } from "./db";
import { userMiddleware } from "./middleware";
import { ContentModel } from "./db";
import { JWT_PASSWORD } from "./config";
import { random } from "./utils/utils";
import cors from "cors";
import { summarizeNotes } from "./ai/summerize";
import { keywordMatch } from "./ai/embedding";
import { extractTwitterContent, extractYouTubeTranscript } from "./utils/extractContent";


const app = express();
app.use(express.json());
app.use(cors());

app.post("/api/v1/signup", async (req, res) => {
    // TODO: zod validation , hash the password
    const username = req.body.username;
    const password = req.body.password;

    try {
        await userModel.create({
            username: username,
            password: password
        })

        res.json({
            message: "User signed up"
        })
    } catch (e) {
        res.status(411).json({
            message: "User already exists"
        })
    }
})

app.post("/api/v1/signin", async (req, res) => {
    const username = req.body.username;
    const password = req.body.password;

    const existingUser = await userModel.findOne({
        username,
        password
    })
    if (existingUser) {
        const token = jwt.sign({
            id: existingUser._id
        }, JWT_PASSWORD)

        res.json({
            token
        })
    } else {
        res.status(403).json({
            message: "Incorrrect credentials"
        })
    }
})


app.get("/api/v1/content", userMiddleware, async (req, res) => {

    const userId = req.userid;
    const content = await ContentModel.find({
        userId: userId
    }).populate("userId", "username")
    res.json({
        content
    })

})

app.delete("/api/v1/content/:id", userMiddleware, async (req, res) => {
    const contentid = req.params.id;
    await ContentModel.deleteOne({
        _id: contentid,
        userId: req.userid
    });
    res.json({ message: "content deleted" });
});


app.post("/api/v1/content", userMiddleware, async (req, res) => {
    const { link, title, type } = req.body;

    try {
        let text = `${title} - ${link}`;

        if (type === "twitter") {
            const tweetText = await extractTwitterContent(link);
            if (tweetText) text = tweetText;
        } else if (type === "youtube") {
            const transcript = await extractYouTubeTranscript(link);
            if (transcript) text = transcript;
        }

        const content = await ContentModel.create({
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
    } catch (error: any) {
        console.error("[/api/v1/content] Error:", error.message || error);
        res.status(500).json({ message: "Internal server error" });
    }
});


app.put(
  "/api/v1/content/:id",
  userMiddleware,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const contentId = req.params.id;
    const userId = req.userid;
    const updateData = req.body;

    try {
      const updatedContent = await ContentModel.findOneAndUpdate(
        { _id: contentId, userid: userId },
        updateData,
        { new: true }
      );

      if (!updatedContent) {
        res.status(404).json({ message: "Content not found or unauthorized" });
        return;  // important to stop further execution
      }

      res.json(updatedContent);
      return;  // also important for clarity
    } catch (err: any) {
        console.log(err);
      res.status(500).json({ message: err.message || "Failed to update content" });
      return;
    }
  }
);




app.post("/api/v1/share", async (req, res) => {
    const share = req.body.share;
    try {
        if (share) {
            await LinkModel.create({

                userId: req.userid,
                hash: random(10)
            })
        } else {
            await LinkModel.deleteOne({
                userId: req.userid
            })
        }
        res.json({
            message: "Updated shareable Link"
        })
    }
    catch (err) {
        console.error(err);
        res.status(500).json({ success: false, error: 'Internal Server Error' });
    }

})

app.get("/api/v1/:shareLink", async (req, res) => {
    const hash = req.params.shareLink

    const link = await LinkModel.findOne({
        hash: hash
    })

    if (!link) {
        res.status(411).json({
            message: "Invalid link"
        })
        return;
    }
    const content = await ContentModel.findOne({
        userId: link.userId
    })
    const user = await userModel.findOne({
        user: link.userId
    })
    res.json({
        username: user?.username,
        content: content
    })

})

app.post("/api/v1/ai/embed", userMiddleware, async (req: Request, res: Response) => {
    const { text } = req.body;

    if (!text) {
        res.status(400).json({ message: "Text is required" });
        return;
    }

    const userContent = await ContentModel.find({ userId: req.userid });
    const embedding = keywordMatch(text, userContent); // or skip if not used
    res.json({ embedding });
});


app.post("/api/v1/ai/answer", userMiddleware, async (req: Request, res: Response) => {
    try {
        const { query } = req.body;

        if (!query) {
            res.status(400).json({ message: "Query is required" });
            return;
        }

        const allNotes = await ContentModel.find({ userId: req.userid }).lean(); // get raw notes

        console.log("[AI] Query:", query);
        console.log("[AI] Total notes:", allNotes.length);
        console.log("[AI] Sample note:", allNotes[0]);

        const relevantNotes = keywordMatch(query, allNotes); // ✅ Now safe to use

        console.log("[AI] Matched note titles:", relevantNotes.map(n => n.title));

        // Filter for completeness before passing to summarizer
        const cleanNotes = relevantNotes.filter(n =>
            [n.title, n.link, n.text, n.type].every(
                field => typeof field === "string" && field.trim().length > 0
            )
        );

        if (!cleanNotes.length) {
            res.status(200).json({
                answer: "I couldn't find any relevant notes for your query.",
                sources: [],
            });
            return;
        }

        const answer = await summarizeNotes(query, cleanNotes);
        res.json({ answer, sources: cleanNotes });

    } catch (err) {
        console.error("[/api/v1/ai/answer] Error:", err);
        res.status(500).json({ message: "AI processing failed" });
    }
});






app.listen(3000);