require("dotenv").config();
const express = require("express");
const cors = require("cors");
const multer = require("multer");
const pdfParse = require("pdf-parse");
const { Ollama } = require("ollama");
const admin = require("firebase-admin");
const { getFirestore } = require("firebase-admin/firestore");

// Initialize Firebase with service account
const serviceAccount = require("./firebase-service-account.json");
admin.initializeApp({
  credential: admin.credential.cert(serviceAccount)
});
const db = getFirestore();

// Set Ollama model name
const MODEL_NAME = "phi3"; // Using Phi-3 model

// Create Ollama client
const ollama = new Ollama({ host: 'http://127.0.0.1:11434' });

const app = express();

app.use(cors());
app.use(express.json());

const upload = multer({ dest: "uploads/" });

app.post("/api/uploadResume", upload.single("resume"), async (req, res) => {
  try {
    const filePath = req.file.path;
    const fileBuffer = require("fs").readFileSync(filePath);
    const pdfData = await pdfParse(fileBuffer);
    const resumeText = pdfData.text;
    
    // Use Ollama Phi-3 to analyze and summarize the resume
    const prompt = `
    You are a professional resume analyzer. Please analyze the following resume and provide a concise summary 
    highlighting key skills, experience, and qualifications. Focus on the most relevant information.
    
    RESUME:
    ${resumeText}
    
    Provide a summary in 3-4 paragraphs.
    `;
    
    const ollamaResponse = await ollama.chat({
       model: MODEL_NAME,
       messages: [{ role: 'user', content: prompt }]
     });
     
     const summary = ollamaResponse.message.content;
    
    // Save summary to Firestore (optional: associate with user)
    // await db.collection("resumes").add({ summary, uploadedAt: new Date() });

    res.json({ summary });
  } catch (err) {
    console.error("Resume parsing error:", err);
    res.status(500).json({ error: "Resume parsing failed" });
  }
});

app.post("/api/generateQuestions", async (req, res) => {
  try {
    const { resumeSummary, role, interviewType, duration } = req.body;

    // Calculate number of questions based on duration (approx. 2-3 min per question)
    const numQuestions = Math.max(Math.ceil(duration / 3), 3); // At least 3 questions
    
    // Create a prompt for Ollama to generate interview questions
    const prompt = `
    You are an expert interviewer for ${role} positions. Based on the following resume summary, 
    generate ${numQuestions} relevant ${interviewType} interview questions.
    
    RESUME SUMMARY:
    ${resumeSummary}
    
    JOB ROLE: ${role}
    INTERVIEW TYPE: ${interviewType}
    DURATION: ${duration} minutes
    
    Generate exactly ${numQuestions} questions that are specific to the candidate's experience and the ${role} position.
    The questions should be detailed enough that each takes approximately 2-3 minutes to answer thoroughly.
    Format your response as a JSON array of strings, with each string being a question.
    Example format: ["Question 1?", "Question 2?", "Question 3?"]
    `;
    
    const ollamaResponse = await ollama.chat({
      model: MODEL_NAME,
      messages: [{ role: 'user', content: prompt }]
    });
    
    // Parse the response to extract questions
    let questions = [];
    try {
      // Try to parse as JSON
      const responseText = ollamaResponse.message.content.trim();
      // Find JSON array in the response (it might be embedded in other text)
      const jsonMatch = responseText.match(/\[.*\]/s);
      
      if (jsonMatch) {
        questions = JSON.parse(jsonMatch[0]);
      } else {
        // Fallback: Split by newlines and clean up
        questions = responseText
          .split('\n')
          .filter(line => line.trim().endsWith('?'))
          .map(line => line.trim());
      }
    } catch (parseError) {
      console.error("Error parsing questions:", parseError);
      // Fallback questions if parsing fails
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
    }
    
    // Ensure we have the right number of questions based on duration
    // Using the same numQuestions variable that was declared earlier
    
    // If we don't have enough questions, add some generic ones
    if (questions.length < numQuestions) {
      const genericQuestions = [
        `Tell me about your experience with ${role}.`,
        `What specific skills do you have that make you a good fit for this ${role} position?`,
        `Describe a challenging project you worked on related to ${role}.`,
        `How do you stay updated with the latest trends in ${interviewType === "Technical" ? "technology" : "industry"}?`,
        `What are your career goals related to ${role}?`
      ];
      
      // Add generic questions until we reach the required number
      while (questions.length < numQuestions && genericQuestions.length > 0) {
        questions.push(genericQuestions.shift());
      }
    }
    
    // Limit to the calculated number of questions
    questions = questions.slice(0, numQuestions);

    res.json({ questions });
  } catch (err) {
    console.error("Question generation error:", err);
    res.status(500).json({ error: "Failed to generate questions" });
  }
});

app.get("/api/userAnalytics", async (req, res) => {
  const { uid } = req.query;
  
  if (!uid) {
    return res.status(400).json({ error: "User ID is required" });
  }
  
  try {
    // Fetch user's interview history from Firestore
    const interviewsSnapshot = await db.collection("interviews")
      .where("userId", "==", uid)
      .orderBy("timestamp", "desc")
      .get();
    
    if (interviewsSnapshot.empty) {
      return res.json({
        resumeHighlights: "",
        performanceSummary: "No interview data available yet.",
        suggestions: ["Complete your first interview to get feedback"],
        pastInterviews: []
      });
    }
    
    // Process interview data
    const pastInterviews = [];
    let totalTechnicalScore = 0;
    let totalCommunicationScore = 0;
    let totalOverallScore = 0;
    let interviewCount = 0;
    
    interviewsSnapshot.forEach(doc => {
      const data = doc.data();
      const scores = data.scores || {};
      
      // Calculate average scores
      if (scores.technicalKnowledge) totalTechnicalScore += scores.technicalKnowledge;
      if (scores.communication) totalCommunicationScore += scores.communication;
      if (scores.overallImpression) totalOverallScore += scores.overallImpression;
      interviewCount++;
      
      // Format interview data for frontend
      pastInterviews.push({
        id: doc.id,
        date: data.timestamp.toDate().toISOString().split('T')[0],
        role: data.role || "",
        interviewType: data.interviewType || "",
        feedback: data.feedback?.feedback || "",
        strengths: data.feedback?.strengths || [],
        improvements: data.feedback?.improvements || [],
        recommendations: data.feedback?.recommendations || [],
        scores: scores,
        questions: data.questions || [],
        answers: data.userAnswers || []
      });
    });
    
    // Generate performance summary based on scores
    const avgTechnical = interviewCount > 0 ? (totalTechnicalScore / interviewCount).toFixed(1) : "N/A";
    const avgCommunication = interviewCount > 0 ? (totalCommunicationScore / interviewCount).toFixed(1) : "N/A";
    const avgOverall = interviewCount > 0 ? (totalOverallScore / interviewCount).toFixed(1) : "N/A";
    
    const performanceSummary = `Based on ${interviewCount} interview(s): Technical: ${avgTechnical}/10, Communication: ${avgCommunication}/10, Overall: ${avgOverall}/10`;
    
    // Get the most recent resume summary
    const resumeHighlights = pastInterviews.length > 0 ? 
      pastInterviews[0].resumeSummary || "No resume data available" : 
      "No resume data available";
    
    // Collect all improvement suggestions
    const allSuggestions = new Set();
    pastInterviews.forEach(interview => {
      (interview.improvements || []).forEach(improvement => {
        allSuggestions.add(improvement);
      });
    });
    
    res.json({
      resumeHighlights,
      performanceSummary,
      suggestions: Array.from(allSuggestions).slice(0, 5), // Top 5 suggestions
      pastInterviews
    });
  } catch (error) {
    console.error("Error fetching user analytics:", error);
    res.status(500).json({ 
      error: "Failed to fetch user analytics",
      message: "An error occurred while retrieving your interview history."
    });
  }
});

app.post("/api/feedback", async (req, res) => {
  try {
    const { resumeSummary, interviewForm, questions, userAnswers, feedback, userId } = req.body;

    // Create a prompt for Ollama to generate interview feedback with scoring
    const prompt = `
    You are an expert interview coach. Analyze the following interview responses and provide constructive feedback.

    RESUME SUMMARY:
    ${resumeSummary}

    JOB ROLE: ${interviewForm.role}
    INTERVIEW TYPE: ${interviewForm.interviewType}

    QUESTIONS AND ANSWERS:
    ${questions.map((q, i) => `Q: ${q}\nA: ${userAnswers[i] || "No answer provided"}`).join('\n\n')}

    Provide specific, actionable feedback on the candidate's responses. Include:
    1. Strengths
    2. Areas for improvement
    3. Specific recommendations for better answers
    4. Improvement suggestions for future interviews

    Also, score the candidate on a scale of 1-10 for each of these categories:
    - technicalKnowledge: Technical expertise and knowledge relevant to the role
    - problemSolving: Ability to analyze and solve problems
    - communication: Clarity and effectiveness of communication
    - experienceRelevance: Relevance of past experience to the role
    - industryKnowledge: Understanding of the industry
    - culturalFit: Alignment with company culture
    - confidence: Level of confidence in responses
    - presentation: Overall presentation and professionalism
    - behavior: Professional behavior and interpersonal skills
    - overallImpression: Overall impression as a candidate

    Format your response as a JSON object with these fields:
    {
      "feedback": "Detailed feedback text with paragraphs...",
      "strengths": ["Strength 1", "Strength 2", ...],
      "improvements": ["Improvement 1", "Improvement 2", ...],
      "recommendations": ["Recommendation 1", "Recommendation 2", ...],
      "scores": {
        "technicalKnowledge": 8,
        "problemSolving": 7,
        "communication": 8,
        "experienceRelevance": 9,
        "industryKnowledge": 7,
        "culturalFit": 8,
        "confidence": 7,
        "presentation": 8,
        "behavior": 9,
        "overallImpression": 8
      }
    }
    `;

    const ollamaResponse = await ollama.chat({
      model: MODEL_NAME,
      messages: [{ role: 'user', content: prompt }]
    });

    let feedbackData = {};
    try {
      // Try to parse the response as JSON
      const responseText = ollamaResponse.message.content.trim();

      // First try to parse the entire response
      try {
        feedbackData = JSON.parse(responseText);
      } catch (e) {
        // If that fails, try to extract JSON using regex
        const jsonMatch = responseText.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          // Clean up the JSON string - replace single quotes with double quotes
          // and ensure property names are double-quoted
          const cleanedJson = jsonMatch[0]
            .replace(/(\w+):/g, '"$1":')  // Add quotes to property names
            .replace(/'/g, '"')           // Replace single quotes with double quotes
            .replace(/,(\s*[}\]])/g, '$1'); // Remove trailing commas

          feedbackData = JSON.parse(cleanedJson);
        } else {
          // If not JSON, use the raw text as feedback
          feedbackData = {
            feedback: responseText,
            strengths: [],
            improvements: [],
            recommendations: [],
            scores: {
              technicalKnowledge: 5,
              problemSolving: 5,
              communication: 5,
              experienceRelevance: 5,
              industryKnowledge: 5,
              culturalFit: 5,
              confidence: 5,
              presentation: 5,
              behavior: 5,
              overallImpression: 5
            }
          };
        }
      }
    } catch (parseError) {
      console.error("Error parsing feedback JSON:", parseError);
      feedbackData = {
        feedback: ollamaResponse.message.content,
        strengths: [],
        improvements: [],
        recommendations: [],
        scores: {
          technicalKnowledge: 5,
          problemSolving: 5,
          communication: 5,
          experienceRelevance: 5,
          industryKnowledge: 5,
          culturalFit: 5,
          confidence: 5,
          presentation: 5,
          behavior: 5,
          overallImpression: 5
        }
      };
    }

    // Store feedback and conversation history in Firebase
    if (userId) {
      try {
        const interviewData = {
          userId,
          timestamp: new Date(),
          resumeSummary,
          role: interviewForm.role,
          interviewType: interviewForm.interviewType,
          duration: interviewForm.duration,
          questions,
          userAnswers,
          feedback: feedbackData,
          scores: feedbackData.scores || {}
        };

        // Add to Firestore
        await db.collection("interviews").add(interviewData);
      } catch (dbError) {
        console.error("Error storing interview data in Firebase:", dbError);
      }
    }

    res.json({
      aiFeedback: feedbackData.feedback,
      strengths: feedbackData.strengths || [],
      improvements: feedbackData.improvements || [],
      recommendations: feedbackData.recommendations || [],
      scores: feedbackData.scores || {}
    });
  } catch (err) {
    console.error("Feedback generation error:", err);
    res.status(500).json({
      error: "Failed to generate feedback",
      aiFeedback: `Thank you for your interview. We're experiencing technical difficulties generating detailed feedback. Please try again later.`
    });
  }
});

app.get("/", (req, res) => {
  res.send("PrepMind backend running");
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});

// This backend uses Ollama for local LLM inference
// No external API keys are required