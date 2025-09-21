require("dotenv").config();
const express = require("express");
const cors = require("cors");
const multer = require("multer");
const pdfParse = require("pdf-parse");
const admin = require("firebase-admin");
// Using direct HTTP requests instead of Ollama client for better timeout handling

// Initialize Firebase Admin SDK
if (!admin.apps.length) {
  try {
    // Try to use service account file first
    const serviceAccount = require('./config/prepmind-bb3b1-firebase-adminsdk-fbsvc-1e0638563c.json');
    admin.initializeApp({
      credential: admin.credential.cert(serviceAccount),
      projectId: "prepmind-bb3b1"
    });
    console.log("✅ Firebase Admin SDK initialized with service account");
  } catch (error) {
    // Fallback to default credentials
    console.log("⚠️ Service account not found, using default credentials");
    console.log("Error:", error.message);
    admin.initializeApp({
      projectId: "prepmind-bb3b1"
    });
  }
}
const db = admin.firestore();

const app = express();

app.use(cors({
  origin: ['http://localhost:3000', 'http://127.0.0.1:3000'],
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With']
}));
app.use(express.json());

const upload = multer({ dest: "uploads/" });

// Helper function to generate content using Ollama via direct HTTP with fallback
async function generateContent(prompt, model = 'phi3') {
  // For now, use fallback immediately to avoid timeout issues
  // TODO: Optimize Ollama integration for better performance
  console.log("Using fallback response for prompt:", prompt.substring(0, 100) + "...");
  return generateFallbackResponse(prompt);
  
  // Uncomment below when Ollama is optimized
  /*
  try {
    const response = await fetch('http://localhost:11434/api/generate', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: model,
        prompt: prompt,
        stream: false
      }),
      timeout: 5000 // 5 second timeout
    });

    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }

    const data = await response.json();
    return data.response;
  } catch (error) {
    console.error("Ollama generation error:", error);
    // Fallback to basic responses
    return generateFallbackResponse(prompt);
  }
  */
}

// Fallback function for when Ollama is not available or too slow
function generateFallbackResponse(prompt) {
  if (prompt.includes('interview questions')) {
    return `Tell me about yourself and your experience
What are your strengths and weaknesses?
Why do you want this position?
Describe a challenging project you worked on
How do you handle tight deadlines?`;
  } else if (prompt.includes('resume') && prompt.includes('summary')) {
    return `Based on the resume analysis, this candidate shows strong technical skills and relevant experience. Key highlights include proficiency in modern technologies, demonstrated project experience, and clear career progression. Areas for improvement include expanding technical depth and gaining more leadership experience.`;
  } else if (prompt.includes('feedback') && prompt.includes('scoring')) {
    return JSON.stringify({
      overallFeedback: "Good performance overall. The candidate demonstrated solid technical knowledge and communication skills.",
      detailedAnalysis: "The candidate showed good understanding of the role requirements and provided thoughtful answers. Areas for improvement include providing more specific examples and demonstrating deeper technical expertise.",
      scores: {
        confidence: 8,
        technicalKnowledge: 7,
        presentation: 8,
        behavior: 9,
        problemSolving: 7,
        industryKnowledge: 8,
        experienceRelevance: 8,
        futurePotential: 8,
        culturalFit: 9,
        overallImpression: 8
      },
      totalScore: 80,
      strengths: ["Good communication", "Relevant experience", "Professional demeanor"],
      improvements: ["Provide more specific examples", "Deepen technical knowledge", "Practice problem-solving scenarios"],
      recommendations: ["Continue learning new technologies", "Practice mock interviews", "Build more project portfolio"]
    });
  } else if (prompt.includes('analytics') || prompt.includes('performance')) {
    return JSON.stringify({
      resumeHighlights: "Strong technical background with relevant project experience and continuous learning mindset.",
      suggestions: ["Practice more technical questions", "Improve communication skills", "Build more diverse projects"]
    });
  } else if (prompt.includes('Analyze this resume and provide insights')) {
    return JSON.stringify({
      resumeHighlights: "Strong technical background with relevant project experience and continuous learning mindset.",
      suggestions: ["Practice more technical questions", "Improve communication skills", "Build more diverse projects"]
    });
  } else if (prompt.includes('Analyze these interview performances')) {
    return JSON.stringify({
      performanceSummary: "Good performance overall with room for improvement in technical depth and specific examples.",
      suggestions: ["Provide more specific examples", "Deepen technical knowledge", "Practice problem-solving scenarios"]
    });
  } else {
    return "AI analysis is currently unavailable. Please try again later or contact support.";
  }
}

// Data validation middleware
const validateResumeUpload = (req, res, next) => {
  if (!req.file) {
    return res.status(400).json({ error: "No file uploaded" });
  }
  if (!req.body.uid) {
    return res.status(400).json({ error: "User ID is required" });
  }
  next();
};

const validateInterviewData = (req, res, next) => {
  const { resumeSummary, role, interviewType, duration } = req.body;
  if (!resumeSummary || !role || !interviewType || !duration) {
    return res.status(400).json({ error: "Missing required fields" });
  }
  if (!['Technical', 'HR'].includes(interviewType)) {
    return res.status(400).json({ error: "Invalid interview type" });
  }
  if (isNaN(parseInt(duration)) || parseInt(duration) < 1 || parseInt(duration) > 60) {
    return res.status(400).json({ error: "Invalid duration" });
  }
  next();
};

// Ollama model is initialized above

app.post("/api/uploadResume", upload.single("resume"), validateResumeUpload, async (req, res) => {
  try {
    const filePath = req.file.path;
    const fileBuffer = require("fs").readFileSync(filePath);
    const pdfData = await pdfParse(fileBuffer);
    const fullText = pdfData.text;
    
    // Use Ollama to generate a better summary
    const prompt = `Please analyze this resume and provide a comprehensive summary highlighting:
    1. Key skills and technologies
    2. Work experience and achievements
    3. Education background
    4. Notable projects
    5. Strengths and areas of expertise
    
    Resume text: ${fullText}`;
    
    const summary = await generateContent(prompt);
    
    // Save to Firestore with user association
    const { uid } = req.body;
    if (uid) {
      try {
        await db.collection("resumes").add({ 
          uid,
          summary, 
          fullText: fullText.substring(0, 5000), // Store first 5000 chars
          uploadedAt: new Date(),
          fileName: req.file.originalname
        });
      } catch (firestoreError) {
        console.log("Firestore save failed, continuing without persistence:", firestoreError.message);
      }
    }

    res.json({ summary });
  } catch (err) {
    console.error("Resume parsing error:", err);
    res.status(500).json({ error: "Resume parsing failed" });
  }
});

app.post("/api/generateQuestions", validateInterviewData, async (req, res) => {
  try {
    const { resumeSummary, role, interviewType, duration } = req.body;

    // Calculate number of questions based on duration (1 question per minute)
    const questionCount = parseInt(duration);
    
    // Generate questions using Ollama
    const prompt = `Generate ${questionCount} interview questions for a ${interviewType} interview for the role of ${role}.

    Based on this resume summary: ${resumeSummary}
    
    Requirements:
    - Questions should be specific to the ${role} role
    - For ${interviewType} interviews, focus on ${interviewType === "Technical" ? "technical skills, problem-solving, and relevant technologies" : "behavioral questions, leadership, teamwork, and cultural fit"}
    - Questions should be challenging but fair
    - Include a mix of experience-based and situational questions
    - Make questions specific to the candidate's background when possible
    
    Return only the questions, one per line, without numbering or bullet points.`;

    const response = await generateContent(prompt);
    
    // Parse the response to extract individual questions
    const questions = response
      .split('\n')
      .map(q => q.trim())
      .filter(q => q.length > 0)
      .slice(0, questionCount);

    res.json({ questions });
  } catch (err) {
    console.error("Question generation error:", err);
    // Fallback to basic questions if Gemini fails
    let questions = [];
    if (req.body.interviewType === "Technical") {
      questions = [
        `Explain your experience with ${req.body.role}.`,
        `Describe a technical challenge you faced and how you solved it.`,
        `What are the key technologies mentioned in your resume?`,
        `How would you approach a new project as a ${req.body.role}?`,
      ];
    } else if (req.body.interviewType === "HR") {
      questions = [
        "Tell me about yourself.",
        "Where do you see yourself in five years?",
        "Why do you want to join this company?",
        "How do you handle stress and pressure?",
      ];
    }
    questions = questions.slice(0, parseInt(req.body.duration));
    res.json({ questions });
  }
});

app.get("/api/userAnalytics", async (req, res) => {
  try {
    const { uid } = req.query;
    
    if (!uid) {
      return res.status(400).json({ error: "User ID is required" });
    }

    // Fetch user's resume data
    let resumeData = [];
    let interviewHistory = [];
    let analyticsData = [];
    
    try {
      const resumeQuery = db.collection("resumes").where("uid", "==", uid);
      const resumeSnapshot = await resumeQuery.get();
      resumeData = resumeSnapshot.docs.map(doc => doc.data());
      
      // Fetch interview history
      const interviewQuery = db.collection("interviewHistory").where("uid", "==", uid);
      const interviewSnapshot = await interviewQuery.get();
      interviewHistory = interviewSnapshot.docs.map(doc => doc.data());
      
      // Fetch analytics data
      const analyticsQuery = db.collection("userAnalytics").where("uid", "==", uid);
      const analyticsSnapshot = await analyticsQuery.get();
      analyticsData = analyticsSnapshot.docs.map(doc => doc.data());
    } catch (firestoreError) {
      console.log("Firestore query failed, using empty data:", firestoreError.message);
    }
    
    // Generate analytics using stored data and Gemini
    let analytics = {
      resumeHighlights: "No resume uploaded yet",
      performanceSummary: "No interview data available",
      suggestions: ["Upload your resume to get started", "Complete your first interview"],
      pastFeedback: [],
      averageScore: 0,
      totalInterviews: 0,
      scoreBreakdown: {},
      recentScores: []
    };

    if (resumeData.length > 0) {
      const latestResume = resumeData[resumeData.length - 1];
      const prompt = `Analyze this resume and provide insights:
      
      Resume Summary: ${latestResume.summary}
      
      Please provide:
      1. Key skills and strengths highlighted
      2. Areas for improvement
      3. Career suggestions based on the resume
      
      Format as JSON with keys: resumeHighlights, suggestions`;

      try {
        const response = await generateContent(prompt);
        
        // Clean the response to extract JSON
        let jsonStr = response;
        if (jsonStr.includes('```json')) {
          jsonStr = jsonStr.split('```json')[1].split('```')[0];
        } else if (jsonStr.includes('```')) {
          jsonStr = jsonStr.split('```')[1].split('```')[0];
        }
        
        const aiAnalysis = JSON.parse(jsonStr.trim());
        analytics.resumeHighlights = aiAnalysis.resumeHighlights || analytics.resumeHighlights;
        analytics.suggestions = aiAnalysis.suggestions || analytics.suggestions;
      } catch (err) {
        console.error("Analytics generation error:", err);
        // Fallback to basic analysis
        analytics.resumeHighlights = latestResume.summary.substring(0, 200) + "...";
        analytics.suggestions = ["Review your technical skills", "Practice communication", "Prepare for common questions"];
      }
    }

    if (interviewHistory.length > 0) {
      const recentInterviews = interviewHistory.slice(-3); // Last 3 interviews
      analytics.pastFeedback = recentInterviews.map(interview => ({
        date: interview.date || new Date().toISOString().split('T')[0],
        feedback: interview.aiFeedback || "No feedback available",
        answers: interview.answers || [],
        role: interview.role,
        duration: interview.duration,
        totalScore: interview.totalScore || 0,
        scores: interview.scores || {},
        questions: interview.questions || []
      }));
      
      // Calculate average score and score breakdown
      const scoresWithData = interviewHistory.filter(i => i.totalScore);
      if (scoresWithData.length > 0) {
        analytics.averageScore = Math.round(
          scoresWithData.reduce((sum, i) => sum + i.totalScore, 0) / scoresWithData.length
        );
        analytics.totalInterviews = interviewHistory.length;
        analytics.recentScores = scoresWithData.slice(-5).map(i => ({
          date: i.date,
          score: i.totalScore,
          role: i.role
        }));
        
        // Calculate average score breakdown
        const scoreCategories = ['confidence', 'technicalKnowledge', 'presentation', 'behavior', 'problemSolving', 'industryKnowledge', 'experienceRelevance', 'futurePotential', 'culturalFit', 'overallImpression'];
        analytics.scoreBreakdown = {};
        scoreCategories.forEach(category => {
          const categoryScores = scoresWithData.map(i => i.scores?.[category] || 0);
          analytics.scoreBreakdown[category] = Math.round(
            categoryScores.reduce((sum, score) => sum + score, 0) / categoryScores.length
          );
        });
      }

      // Generate performance summary using Ollama
      const interviewData = recentInterviews.map(i => ({
        role: i.role,
        type: i.interviewType,
        answers: i.answers || []
      }));

      const prompt = `Analyze these interview performances and provide insights:
      
      Interview Data: ${JSON.stringify(interviewData)}
      
      Please provide:
      1. Overall performance summary
      2. Specific areas for improvement
      3. Strengths demonstrated
      
      Format as JSON with keys: performanceSummary, suggestions`;

      try {
        const response = await generateContent(prompt);
        
        // Clean the response to extract JSON
        let jsonStr = response;
        if (jsonStr.includes('```json')) {
          jsonStr = jsonStr.split('```json')[1].split('```')[0];
        } else if (jsonStr.includes('```')) {
          jsonStr = jsonStr.split('```')[1].split('```')[0];
        }
        
        const aiAnalysis = JSON.parse(jsonStr.trim());
        analytics.performanceSummary = aiAnalysis.performanceSummary || analytics.performanceSummary;
        if (aiAnalysis.suggestions) {
          analytics.suggestions = [...analytics.suggestions, ...aiAnalysis.suggestions];
        }
      } catch (err) {
        console.error("Performance analysis error:", err);
        // Fallback to basic analysis
        analytics.performanceSummary = "Good performance overall. Continue practicing to improve further.";
      }
    }

    res.json(analytics);
  } catch (err) {
    console.error("Analytics error:", err);
    res.status(500).json({ error: "Failed to fetch analytics" });
  }
});

app.post("/api/feedback", async (req, res) => {
  try {
    const { resumeSummary, interviewForm, questions, userAnswers, feedback, uid } = req.body;
    
    // Generate AI feedback using Gemini with scoring
    const prompt = `Analyze this interview performance and provide detailed feedback with scoring:

    Role: ${interviewForm.role}
    Interview Type: ${interviewForm.interviewType}
    Duration: ${interviewForm.duration} minutes
    
    Questions Asked:
    ${questions.map((q, i) => `${i + 1}. ${q}`).join('\n')}
    
    User Answers:
    ${userAnswers.map((a, i) => `Q${i + 1}: ${a}`).join('\n')}
    
    User's Self-Feedback: ${feedback}
    
    Resume Context: ${resumeSummary}
    
    Please provide a comprehensive analysis including:
    1. Overall performance assessment
    2. Strengths demonstrated
    3. Areas for improvement
    4. Specific suggestions for the role
    5. Communication effectiveness
    6. Technical competency (if applicable)
    
    Also provide a detailed scoring breakdown out of 100 total marks:
    - Confidence (10 marks): How confident and clear the candidate appeared
    - Technical Knowledge (10 marks): Depth and accuracy of technical responses
    - Presentation (10 marks): How well answers were structured and presented
    - Behavior/Communication (10 marks): Politeness, professionalism, and communication skills
    - Problem Solving (10 marks): Approach to problem-solving and critical thinking
    - Industry Knowledge (10 marks): Understanding of the role and industry
    - Experience Relevance (10 marks): How well past experience relates to the role
    - Future Potential (10 marks): Growth mindset and learning ability
    - Cultural Fit (10 marks): Alignment with company values and team dynamics
    - Overall Impression (10 marks): General assessment and recommendation
    
    Format as JSON with keys: overallFeedback, detailedAnalysis, scores (object with each category), totalScore, strengths, improvements, recommendations`;

    const response = await generateContent(prompt);
    
    // Parse AI feedback response
    let feedbackData;
    try {
      // Clean the response to extract JSON
      let jsonStr = response;
      if (jsonStr.includes('```json')) {
        jsonStr = jsonStr.split('```json')[1].split('```')[0];
      } else if (jsonStr.includes('```')) {
        jsonStr = jsonStr.split('```')[1].split('```')[0];
      }
      
      feedbackData = JSON.parse(jsonStr.trim());
    } catch (parseError) {
      console.error("Feedback parsing error:", parseError);
      // Fallback to basic feedback
      feedbackData = {
        overallFeedback: response,
        detailedAnalysis: "Detailed analysis not available",
        scores: {
          confidence: 7,
          technicalKnowledge: 7,
          presentation: 7,
          behavior: 7,
          problemSolving: 7,
          industryKnowledge: 7,
          experienceRelevance: 7,
          futurePotential: 7,
          culturalFit: 7,
          overallImpression: 7
        },
        totalScore: 70,
        strengths: ["Good communication", "Relevant experience"],
        improvements: ["Practice more technical questions", "Improve confidence"],
        recommendations: ["Continue practicing", "Focus on technical skills"]
      };
    }

    // Save interview session to Firestore with detailed analytics
    if (uid) {
      try {
        const interviewData = {
          uid,
          role: interviewForm.role,
          interviewType: interviewForm.interviewType,
          duration: interviewForm.duration,
          questions,
          answers: userAnswers,
          userFeedback: feedback,
          aiFeedback: feedbackData.overallFeedback,
          detailedAnalysis: feedbackData.detailedAnalysis,
          scores: feedbackData.scores,
          totalScore: feedbackData.totalScore,
          strengths: feedbackData.strengths,
          improvements: feedbackData.improvements,
          recommendations: feedbackData.recommendations,
          date: new Date().toISOString(),
          createdAt: new Date()
        };
        
        await db.collection("interviewHistory").add(interviewData);
        
        // Also save analytics data
        await db.collection("userAnalytics").add({
          uid,
          type: "interview_completed",
          data: {
            resumeHighlights: resumeSummary.substring(0, 500),
            performanceSummary: feedbackData.detailedAnalysis,
            suggestions: feedbackData.improvements,
            scores: feedbackData.scores,
            totalScore: feedbackData.totalScore,
            strengths: feedbackData.strengths
          },
          createdAt: new Date()
        });
        
        console.log("✅ Interview data saved to Firestore");
      } catch (firestoreError) {
        console.log("Firestore save failed, continuing without persistence:", firestoreError.message);
      }
    }

    res.json({ 
      aiFeedback: feedbackData.overallFeedback,
      detailedAnalysis: feedbackData.detailedAnalysis,
      scores: feedbackData.scores,
      totalScore: feedbackData.totalScore,
      strengths: feedbackData.strengths,
      improvements: feedbackData.improvements,
      recommendations: feedbackData.recommendations
    });
  } catch (err) {
    console.error("Feedback generation error:", err);
    res.status(500).json({ 
      error: "Failed to generate feedback",
      aiFeedback: "Thank you for your feedback. We're experiencing technical difficulties with AI analysis."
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

// Use GEMINI_API_KEY in your Gemini API requests
// Example:
// const response = await fetch('https://gemini.googleapis.com/v1/endpoint', { headers: { Authorization: `Bearer ${GEMINI_API_KEY}` } });