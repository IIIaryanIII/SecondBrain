import { Hash } from "lucide-react";
import mongoose, {model, Schema} from "mongoose";
import { Embedding } from "ai";

mongoose.connect("mongo db server here")
const UserSchema = new Schema ({
    username: {type: String, unique: true},
    password: {type: String, }
})

export const userModel = model("User", UserSchema);

const ContentSchema = new Schema({
    title: String,
    link: String,
    text: String,
    tags: [{type: mongoose.Types.ObjectId, ref: 'Tag'}],
    type: String,
    userId:{type: mongoose.Types.ObjectId, ref: 'User', required: true},
    embedding: [Number],
})

export const ContentModel = model("Content", ContentSchema);

const LinkSchema = new Schema({
    hash: String,
    userId:{type: mongoose.Types.ObjectId, ref: 'User', required: true, unique: true},
})

export const LinkModel = model("Links", LinkSchema);