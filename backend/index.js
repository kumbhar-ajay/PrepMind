require("dotenv").config();
const express = require("express");
const cors = require("cors");
const multer = require("multer");
const pdfParse = require("pdf-parse");
const { initializeApp, applicationDefault } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");

initializeApp({ credential: applicationDefault() });
const db = getFirestore();

const app = express();

app.use(cors());
app.use(express.json());

const upload = multer({ dest: "uploads/" });

const GEMINI_API_KEY = process.env.GEMINI_API_KEY;

app.post("/api/uploadResume", upload.single("resume"), async (req, res) => {
  try {
    const filePath = req.file.path;
    const fileBuffer = require("fs").readFileSync(filePath);
    const pdfData = await pdfParse(fileBuffer);
    const summary = pdfData.text.slice(0, 1000); // First 1000 chars as summary

    // Save summary to Firestore (optional: associate with user)
    // await db.collection("resumes").add({ summary, uploadedAt: new Date() });

    res.json({ summary });
  } catch (err) {
    res.status(500).json({ error: "Resume parsing failed" });
  }
});

app.post("/api/generateQuestions", async (req, res) => {
  const { resumeSummary, role, interviewType, duration } = req.body;

  // Example: Use Gemini API key (replace with actual Gemini API call)
  // const apiKey = process.env.GEMINI_API_KEY;
  // const geminiResponse = await fetchGeminiQuestions(apiKey, resumeSummary, role, interviewType);

  let questions = [];
  if (interviewType === "Technical") {
    questions = [
      `Explain your experience with ${role}.`,
      `Describe a technical challenge you faced and how you solved it.`,
      `What are the key technologies mentioned in your resume?`,
      `How would you approach a new project as a ${role}?`,
    ];
  } else if (interviewType === "HR") {
    questions = [
      "Tell me about yourself.",
      "Where do you see yourself in five years?",
      "Why do you want to join this company?",
      "How do you handle stress and pressure?",
    ];
  }
  // Optionally, limit questions based on duration
  questions = questions.slice(
    0,
    duration >= 20 ? 4 : duration >= 15 ? 3 : 2
  );

  res.json({ questions });
});

app.get("/api/userAnalytics", async (req, res) => {
  const { uid } = req.query;
  // TODO: Fetch analytics from Firestore or generate dummy data
  res.json({
    resumeHighlights: "Key skills: JavaScript, React, Node.js",
    performanceSummary: "You performed well in technical questions.",
    suggestions: ["Improve communication skills", "Review system design basics"],
    pastFeedback: [
      {
        date: "2024-06-01",
        feedback: "Good technical depth, needs more clarity in answers.",
        answers: ["I worked on a MERN stack project...", "I want to join because..."],
      },
    ],
  });
});

app.post("/api/feedback", async (req, res) => {
  const { resumeSummary, interviewForm, questions, userAnswers, feedback } = req.body;
  // TODO: Use Gemini API for real feedback. For now, return dummy feedback.
  res.json({
    aiFeedback: `Thank you for your feedback. Based on your answers, you should review topics related to ${interviewForm.role}. Communication skills can be improved.`,
  });
});

app.get("/", (req, res) => {
  res.send("PrepMind backend running");
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});

// Use GEMINI_API_KEY in your Gemini API requests
// Example:
// const response = await fetch('https://gemini.googleapis.com/v1/endpoint', { headers: { Authorization: `Bearer ${GEMINI_API_KEY}` } });