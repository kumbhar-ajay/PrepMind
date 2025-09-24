import React, { useEffect, useState } from "react";
import { auth, db } from "./firebase";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { collection, getDocs, query, where } from "firebase/firestore";
import { 
  Button, 
  Card, 
  CardContent, 
  Typography, 
  Box, 
  Grid, 
  Paper,
  Chip,
  LinearProgress,
  Alert,
  Snackbar,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Divider
} from "@mui/material";
import { 
  Upload as UploadIcon, 
  Mic as MicIcon, 
  Keyboard as KeyboardIcon,
  SkipNext as SkipIcon,
  Stop as StopIcon,
  Assessment as AnalyticsIcon,
  History as HistoryIcon
} from "@mui/icons-material";
import axios from "axios";

function Dashboard() {
  const [user, setUser] = useState(null);
  const [history, setHistory] = useState([]);
  const [resumeSummary, setResumeSummary] = useState(null);
  const [showInterviewForm, setShowInterviewForm] = useState(false);
  const [interviewForm, setInterviewForm] = useState({
    role: "",
    interviewType: "Technical",
    duration: 10
  });
  const [questions, setQuestions] = useState([]);
  const [interviewActive, setInterviewActive] = useState(false);
  const [currentQuestionIdx, setCurrentQuestionIdx] = useState(0);
  const [aiTranscription, setAiTranscription] = useState("");
  const [userTranscription, setUserTranscription] = useState("");
  const [userAnswers, setUserAnswers] = useState([]);
  const [showFeedbackForm, setShowFeedbackForm] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [aiFeedback, setAiFeedback] = useState("");
  const [analytics, setAnalytics] = useState(null);
  const [manualAnswer, setManualAnswer] = useState("");
  const [showManualInput, setShowManualInput] = useState(false);
  const [timer, setTimer] = useState(0);
  const [timerActive, setTimerActive] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [questionStartTime, setQuestionStartTime] = useState(null);
  const [answerTimeLimit, setAnswerTimeLimit] = useState(60); // 60 seconds per question
  const [loading, setLoading] = useState(false);
  const [snackbar, setSnackbar] = useState({ open: false, message: "", severity: "info" });
  const [uploadProgress, setUploadProgress] = useState(0);
  const [detailedFeedback, setDetailedFeedback] = useState(null);
  const [selectedInterview, setSelectedInterview] = useState(null);

  const synth = window.speechSynthesis;
  let recognition;

  const showSnackbar = (message, severity = "info") => {
    setSnackbar({ open: true, message, severity });
  };

  const handleCloseSnackbar = () => {
    setSnackbar({ ...snackbar, open: false });
  };

  if ('webkitSpeechRecognition' in window) {
    recognition = new window.webkitSpeechRecognition();
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.lang = 'en-US';
    recognition.maxAlternatives = 1;
  }

  const speakAIQuestion = (text) => {
    setAiTranscription(text);
    const utter = new window.SpeechSynthesisUtterance(text);
    utter.onend = () => {
      // After question is spoken, wait 2 seconds then start listening
      setTimeout(() => {
        startAnswering();
      }, 2000);
    };
    synth.speak(utter);
  };

  const startAnswering = () => {
    setQuestionStartTime(Date.now());
    setUserTranscription("");
    setShowManualInput(false);
    setIsListening(true);
    
    // Set a timeout for answering (30 seconds)
    const answerTimeout = setTimeout(() => {
      if (isListening) {
        setIsListening(false);
        setShowManualInput(true);
        setUserTranscription("Time's up! Please type your answer or click 'Skip Question'.");
      }
    }, 30000);
    
    if (!recognition) {
      setShowManualInput(true);
      setIsListening(false);
      clearTimeout(answerTimeout);
      return;
    }
    
    recognition.start();
    recognition.onresult = (event) => {
      clearTimeout(answerTimeout);
      const transcript = event.results[0][0].transcript;
      setUserTranscription(transcript);
      setUserAnswers(prev => [...prev, transcript]);
      setIsListening(false);
      
      // Wait 3 seconds before moving to next question
      setTimeout(() => {
        moveToNextQuestion();
      }, 3000);
    };
    
    recognition.onerror = (event) => {
      clearTimeout(answerTimeout);
      console.log("Speech recognition error:", event.error);
      setUserTranscription("Could not recognize speech. Please type your answer.");
      setShowManualInput(true);
      setIsListening(false);
    };
    
    recognition.onend = () => {
      clearTimeout(answerTimeout);
      setIsListening(false);
    };
  };

  const moveToNextQuestion = () => {
        if (currentQuestionIdx + 1 < questions.length) {
          setCurrentQuestionIdx(currentQuestionIdx + 1);
        } else {
          setInterviewActive(false);
          setShowFeedbackForm(true);
        }
  };

  const skipQuestion = () => {
    setUserTranscription("Skipped");
    setUserAnswers(prev => [...prev, "Skipped"]);
    setShowManualInput(false);
    setIsListening(false);
    moveToNextQuestion();
  };

  const handleManualAnswerSubmit = (e) => {
    e.preventDefault();
    if (manualAnswer.trim() === "") return;
    setUserTranscription(manualAnswer);
    setUserAnswers(prev => [...prev, manualAnswer]);
    setManualAnswer("");
    setShowManualInput(false);
    setIsListening(false);
    
    // Wait 3 seconds before moving to next question
    setTimeout(() => {
      moveToNextQuestion();
    }, 3000);
  };

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      if (currentUser) {
        fetchHistory(currentUser.uid);
        fetchAnalytics(currentUser.uid);
      }
    });
    return () => {
      unsubscribe();
      // Cleanup on unmount
      if (recognition) {
        recognition.stop();
      }
      synth.cancel();
    };
  }, []);

  const fetchHistory = async (uid) => {
    const q = query(collection(db, "interviewHistory"), where("uid", "==", uid));
    const querySnapshot = await getDocs(q);
    setHistory(querySnapshot.docs.map(doc => doc.data()));
  };

  const fetchAnalytics = async (uid) => {
    try {
      const res = await axios.get(`http://localhost:5000/api/userAnalytics?uid=${uid}`);
      setAnalytics(res.data);
    } catch (err) {
      setAnalytics(null);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    window.location.href = "/";
  };

  const handleResumeUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    
    // Validate file type
    const allowedTypes = ['application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'];
    if (!allowedTypes.includes(file.type)) {
      showSnackbar("Please upload a PDF or Word document", "error");
      return;
    }
    
    // Validate file size (5MB limit)
    if (file.size > 5 * 1024 * 1024) {
      showSnackbar("File size must be less than 5MB", "error");
      return;
    }
    
    setLoading(true);
    setUploadProgress(0);
    
    const formData = new FormData();
    formData.append("resume", file);
    formData.append("uid", user.uid);
    
    try {
      // Simulate progress
      const progressInterval = setInterval(() => {
        setUploadProgress(prev => Math.min(prev + 10, 90));
      }, 200);
      
      const res = await axios.post("http://localhost:5000/api/uploadResume", formData, {
        headers: { "Content-Type": "multipart/form-data" }
      });
      
      clearInterval(progressInterval);
      setUploadProgress(100);
      setResumeSummary(res.data.summary);
      showSnackbar("Resume uploaded and analyzed successfully!", "success");
    } catch (err) {
      console.error("Resume upload error:", err);
      showSnackbar("Resume upload failed: " + (err.response?.data?.error || err.message), "error");
    } finally {
      setLoading(false);
      setUploadProgress(0);
    }
  };

  const handleInterviewFormChange = (e) => {
    setInterviewForm({
      ...interviewForm,
      [e.target.name]: e.target.value
    });
  };

  const handleInterviewStart = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await axios.post("http://localhost:5000/api/generateQuestions", {
        resumeSummary,
        ...interviewForm
      });
      setQuestions(res.data.questions);
      setShowInterviewForm(false);
      setTimer(parseInt(interviewForm.duration) * 60); // duration in seconds
      setTimerActive(true);
      showSnackbar(`Generated ${res.data.questions.length} interview questions!`, "success");
    } catch (err) {
      console.error("Question generation error:", err);
      showSnackbar("Failed to generate interview questions: " + (err.response?.data?.error || err.message), "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let interval;
    if (timerActive && timer > 0) {
      interval = setInterval(() => {
        setTimer((prev) => prev - 1);
      }, 1000);
    } else if (timer === 0 && timerActive) {
      setInterviewActive(false);
      setShowFeedbackForm(true);
      setTimerActive(false);
    }
    return () => clearInterval(interval);
  }, [timerActive, timer]);

  useEffect(() => {
    if (interviewActive && questions.length > 0 && currentQuestionIdx < questions.length && timer > 0) {
      // Only speak the question once when the question index changes
      speakAIQuestion(questions[currentQuestionIdx]);
    }
    // eslint-disable-next-line
  }, [interviewActive, currentQuestionIdx, questions]);

  const startInterviewSession = () => {
    setInterviewActive(true);
    setCurrentQuestionIdx(0);
    setUserAnswers([]);
    setAiTranscription("");
    setUserTranscription("");
    setShowManualInput(false);
    setIsListening(false);
    setTimer(parseInt(interviewForm.duration) * 60);
    setTimerActive(true);
  };

  const stopInterview = () => {
    setInterviewActive(false);
    setIsListening(false);
    setTimerActive(false);
    if (recognition) {
      recognition.stop();
    }
    synth.cancel();
  };

  const handleFeedbackSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await axios.post("http://localhost:5000/api/feedback", {
        resumeSummary,
        interviewForm,
        questions,
        userAnswers,
        feedback,
        uid: user.uid
      });
      
      setAiFeedback(res.data.aiFeedback);
      setDetailedFeedback({
        detailedAnalysis: res.data.detailedAnalysis,
        scores: res.data.scores,
        totalScore: res.data.totalScore,
        strengths: res.data.strengths,
        improvements: res.data.improvements,
        recommendations: res.data.recommendations
      });
      
      setShowFeedbackForm(false);
      showSnackbar(`Interview completed! Your score: ${res.data.totalScore}/100`, "success");
      
      // Refresh analytics after feedback submission
      fetchAnalytics(user.uid);
    } catch (err) {
      console.error("Feedback submission error:", err);
      showSnackbar("Failed to get AI feedback: " + (err.response?.data?.error || err.message), "error");
    } finally {
      setLoading(false);
    }
  };

  if (!user) return (
    <Box display="flex" justifyContent="center" alignItems="center" minHeight="100vh">
      <LinearProgress sx={{ width: "50%" }} />
    </Box>
  );

  return (
    <Box sx={{ minHeight: "100vh", backgroundColor: "#f5f5f5" }}>
      {/* Header */}
      <Paper elevation={2} sx={{ p: 2, mb: 3 }}>
        <Box display="flex" justifyContent="space-between" alignItems="center">
          <Typography variant="h4" component="h1" color="primary">
            🎯 PrepMind
          </Typography>
          <Box display="flex" alignItems="center" gap={2}>
            <Typography variant="h6">Welcome, {user.displayName}</Typography>
            <Button variant="outlined" onClick={handleSignOut}>
              Sign Out
            </Button>
          </Box>
        </Box>
      </Paper>

      <Box sx={{ p: 3 }}>
        <Grid container spacing={3}>
          {/* Resume Upload Section */}
          <Grid size={{ xs: 12, md: 6 }}>
            <Card elevation={3}>
              <CardContent>
                <Box display="flex" alignItems="center" mb={2}>
                  <UploadIcon color="primary" sx={{ mr: 1 }} />
                  <Typography variant="h6">Resume Upload</Typography>
                </Box>
                
                {!resumeSummary ? (
                  <Box>
                    <input
                      type="file"
                      accept=".pdf,.doc,.docx"
                      onChange={handleResumeUpload}
                      style={{ display: "none" }}
                      id="resume-upload"
                    />
                    <label htmlFor="resume-upload">
                      <Button
                        variant="contained"
                        component="span"
                        startIcon={<UploadIcon />}
                        disabled={loading}
                        sx={{ mb: 2 }}
                      >
                        Upload Resume
                      </Button>
                    </label>
                    {loading && (
                      <Box sx={{ mt: 2 }}>
                        <LinearProgress variant="determinate" value={uploadProgress} />
                        <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                          Analyzing resume... {uploadProgress}%
                        </Typography>
                      </Box>
                    )}
                    <Typography variant="body2" color="text.secondary">
                      Supported formats: PDF, DOC, DOCX (Max 5MB)
                    </Typography>
                  </Box>
                ) : (
                  <Box>
                    <Alert severity="success" sx={{ mb: 2 }}>
                      Resume uploaded successfully!
                    </Alert>
                    <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                      Resume Summary:
                    </Typography>
                    <Paper sx={{ p: 2, backgroundColor: "#f8f9fa", maxHeight: 200, overflow: "auto" }}>
                      <Typography variant="body2" sx={{ whiteSpace: "pre-wrap" }}>
                        {resumeSummary}
                      </Typography>
                    </Paper>
                    <Button
                      variant="outlined"
                      onClick={() => setResumeSummary(null)}
                      sx={{ mt: 2 }}
                    >
                      Upload New Resume
                    </Button>
                  </Box>
                )}
              </CardContent>
            </Card>
          </Grid>

          {/* Interview Setup Section */}
          <Grid size={{ xs: 12, md: 6 }}>
            <Card elevation={3}>
              <CardContent>
                <Typography variant="h6" sx={{ mb: 2 }}>
                  🎤 AI Interview Setup
                </Typography>
                
                {!showInterviewForm && !questions.length && (
        <Button
          variant="contained"
          onClick={() => setShowInterviewForm(true)}
          disabled={!resumeSummary}
                    startIcon={<MicIcon />}
                    size="large"
                    sx={{ mb: 2 }}
        >
          Start AI Interview
        </Button>
                )}

      {showInterviewForm && (
                  <Box component="form" onSubmit={handleInterviewStart}>
                    <Grid container spacing={2}>
                      <Grid size={12}>
                        <Typography variant="subtitle2" gutterBottom>
                          Role
                        </Typography>
            <input
              type="text"
              name="role"
              value={interviewForm.role}
              onChange={handleInterviewFormChange}
                          placeholder="e.g., Software Engineer, Data Scientist"
              required
                          style={{
                            width: "100%",
                            padding: "8px",
                            borderRadius: "4px",
                            border: "1px solid #ccc"
                          }}
                        />
                      </Grid>
                      <Grid size={6}>
                        <Typography variant="subtitle2" gutterBottom>
                          Interview Type
                        </Typography>
            <select
              name="interviewType"
              value={interviewForm.interviewType}
              onChange={handleInterviewFormChange}
              required
                          style={{
                            width: "100%",
                            padding: "8px",
                            borderRadius: "4px",
                            border: "1px solid #ccc"
                          }}
            >
              <option value="Technical">Technical</option>
              <option value="HR">HR</option>
            </select>
                      </Grid>
                      <Grid size={6}>
                        <Typography variant="subtitle2" gutterBottom>
                          Duration
                        </Typography>
            <select
              name="duration"
              value={interviewForm.duration}
              onChange={handleInterviewFormChange}
              required
                          style={{
                            width: "100%",
                            padding: "8px",
                            borderRadius: "4px",
                            border: "1px solid #ccc"
                          }}
                        >
                          <option value={10}>10 minutes</option>
                          <option value={15}>15 minutes</option>
                          <option value={20}>20 minutes</option>
            </select>
                      </Grid>
                      <Grid size={12}>
                        <Button
                          type="submit"
                          variant="contained"
                          disabled={loading}
                          fullWidth
                        >
                          {loading ? "Generating Questions..." : "Generate Questions"}
          </Button>
                      </Grid>
                    </Grid>
                  </Box>
      )}

      {questions.length > 0 && !interviewActive && !showFeedbackForm && (
                  <Box sx={{ mt: 2 }}>
                    <Alert severity="info" sx={{ mb: 2 }}>
                      {questions.length} questions generated! Ready to start?
                    </Alert>
                    <Button
                      variant="contained"
                      onClick={startInterviewSession}
                      startIcon={<MicIcon />}
                      size="large"
                      fullWidth
                    >
            Start Interview Session
          </Button>
                  </Box>
                )}
              </CardContent>
            </Card>
          </Grid>
        </Grid>

        {/* Interview Active Section */}
      {interviewActive && (
          <Card elevation={4} sx={{ mt: 3, border: "2px solid #1976d2" }}>
            <CardContent>
              <Box display="flex" justifyContent="space-between" alignItems="center" mb={3}>
                <Typography variant="h5" color="primary">
                  🎤 Interview in Progress
                </Typography>
                <Button 
                  variant="outlined" 
                  color="error"
                  startIcon={<StopIcon />}
                  onClick={stopInterview}
                >
                  Stop Interview
                </Button>
              </Box>
              
              <Grid container spacing={3}>
                <Grid size={{ xs: 12, md: 6 }}>
                  <Paper sx={{ p: 2, backgroundColor: "#f8f9fa" }}>
                    <Typography variant="h6" gutterBottom>
                      ⏰ Time Left: {Math.floor(timer / 60)}:{("0" + (timer % 60)).slice(-2)}
                    </Typography>
                    <LinearProgress 
                      variant="determinate" 
                      value={(timer / (parseInt(interviewForm.duration) * 60)) * 100}
                      sx={{ height: 8, borderRadius: 4 }}
                    />
                  </Paper>
                </Grid>
                
                <Grid size={{ xs: 12, md: 6 }}>
                  <Paper sx={{ p: 2, backgroundColor: "#e3f2fd" }}>
                    <Typography variant="h6" gutterBottom>
                      ❓ Question {currentQuestionIdx + 1} of {questions.length}
                    </Typography>
                    <Typography variant="body1">
                      {aiTranscription}
                    </Typography>
                  </Paper>
                </Grid>
              </Grid>
              
              {isListening && (
                <Alert severity="info" sx={{ mt: 2, mb: 2 }}>
                  <Box display="flex" alignItems="center">
                    <MicIcon sx={{ mr: 1 }} />
                    <Typography variant="body1" sx={{ fontWeight: "bold" }}>
                      Listening... Speak now!
                    </Typography>
                  </Box>
                </Alert>
              )}
              
              {userTranscription && (
                <Paper sx={{ p: 2, mt: 2, backgroundColor: "#e8f5e8" }}>
                  <Typography variant="h6" gutterBottom>
                    ✅ Your Answer:
                  </Typography>
                  <Typography variant="body1">
                    {userTranscription}
                  </Typography>
                </Paper>
              )}
              
          {showManualInput && (
                <Paper sx={{ p: 2, mt: 2 }}>
                  <Typography variant="h6" gutterBottom>
                    ✍️ Type your answer:
                  </Typography>
                  <Box component="form" onSubmit={handleManualAnswerSubmit}>
                    <textarea
                value={manualAnswer}
                onChange={e => setManualAnswer(e.target.value)}
                      rows={4}
                      placeholder="Type your answer here..."
                required
                      style={{
                        width: "100%",
                        padding: "12px",
                        borderRadius: "8px",
                        border: "1px solid #ccc",
                        fontSize: "16px",
                        fontFamily: "inherit"
                      }}
                    />
                    <Box sx={{ mt: 2, display: "flex", gap: 1, flexWrap: "wrap" }}>
                      <Button type="submit" variant="contained" color="primary">
                Submit Answer
              </Button>
                      <Button 
                        type="button" 
                        variant="outlined" 
                        startIcon={<MicIcon />}
                        onClick={() => {
                          setShowManualInput(false);
                          startAnswering();
                        }}
                      >
                        Try Voice Again
                      </Button>
                      <Button 
                        type="button" 
                        variant="outlined" 
                        color="secondary"
                        startIcon={<SkipIcon />}
                        onClick={skipQuestion}
                      >
                        Skip Question
                      </Button>
                    </Box>
                  </Box>
                </Paper>
              )}
              
              {!isListening && !showManualInput && !userTranscription && (
                <Box sx={{ mt: 3, display: "flex", gap: 2, flexWrap: "wrap" }}>
                  <Button 
                    variant="contained" 
                    color="primary"
                    startIcon={<MicIcon />}
                    onClick={startAnswering}
                    size="large"
                  >
                    Start Answering
                  </Button>
                  <Button 
                    variant="outlined" 
                    startIcon={<KeyboardIcon />}
                    onClick={() => setShowManualInput(true)}
                    size="large"
                  >
                    Type Answer Instead
                  </Button>
                  <Button 
                    variant="outlined" 
                    color="secondary"
                    startIcon={<SkipIcon />}
                    onClick={skipQuestion}
                    size="large"
                  >
                    Skip Question
                  </Button>
                </Box>
              )}
            </CardContent>
          </Card>
        )}
        {/* Feedback Form */}
      {showFeedbackForm && (
          <Card elevation={3} sx={{ mt: 3 }}>
            <CardContent>
              <Typography variant="h5" gutterBottom>
                📝 Interview Feedback
              </Typography>
              <Box component="form" onSubmit={handleFeedbackSubmit}>
                <Typography variant="subtitle1" gutterBottom>
                  How do you think you performed in this interview?
                </Typography>
            <textarea
              value={feedback}
              onChange={e => setFeedback(e.target.value)}
              rows={4}
                  placeholder="Share your thoughts about your performance, areas you felt confident about, and areas for improvement..."
              required
                  style={{
                    width: "100%",
                    padding: "12px",
                    borderRadius: "8px",
                    border: "1px solid #ccc",
                    fontSize: "16px",
                    fontFamily: "inherit",
                    resize: "vertical"
                  }}
                />
                <Button 
                  type="submit" 
                  variant="contained" 
                  color="primary"
                  sx={{ mt: 2 }}
                  disabled={loading}
                >
                  {loading ? "Generating Feedback..." : "Submit Feedback"}
          </Button>
              </Box>
            </CardContent>
          </Card>
      )}

        {/* AI Feedback */}
      {aiFeedback && (
          <Card elevation={3} sx={{ mt: 3 }}>
            <CardContent>
              <Typography variant="h5" gutterBottom color="primary">
                🤖 AI Feedback
              </Typography>
              
              {detailedFeedback && (
                <Box sx={{ mb: 3 }}>
                  <Paper sx={{ p: 2, backgroundColor: "#e8f5e8", mb: 2 }}>
                    <Typography variant="h4" color="primary" align="center">
                      Score: {detailedFeedback.totalScore}/100
                    </Typography>
                  </Paper>
                  
                  <Grid container spacing={2} sx={{ mb: 2 }}>
                    {Object.entries(detailedFeedback.scores || {}).map(([category, score]) => (
                      <Grid size={{ xs: 6, md: 4 }} key={category}>
                        <Paper sx={{ p: 1, textAlign: "center" }}>
                          <Typography variant="body2" color="text.secondary">
                            {category.replace(/([A-Z])/g, ' $1').replace(/^./, str => str.toUpperCase())}
                          </Typography>
                          <Typography variant="h6" color="primary">
                            {score}/10
                          </Typography>
                        </Paper>
                      </Grid>
                    ))}
                  </Grid>
                </Box>
              )}
              
              <Paper sx={{ p: 2, backgroundColor: "#f8f9fa" }}>
                <Typography variant="body1" sx={{ whiteSpace: "pre-wrap" }}>
                  {aiFeedback}
                </Typography>
              </Paper>
              
              {detailedFeedback && (
                <Box sx={{ mt: 2 }}>
                  <Typography variant="h6" gutterBottom>
                    📊 Detailed Analysis
                  </Typography>
                  <Typography variant="body2" sx={{ whiteSpace: "pre-wrap", mb: 2 }}>
                    {detailedFeedback.detailedAnalysis}
                  </Typography>
                  
                  <Grid container spacing={2}>
                    <Grid size={{ xs: 12, md: 4 }}>
                      <Paper sx={{ p: 2, backgroundColor: "#e8f5e8" }}>
                        <Typography variant="h6" gutterBottom>
                          ✅ Strengths
                        </Typography>
                        {detailedFeedback.strengths?.map((strength, idx) => (
                          <Typography key={idx} variant="body2">• {strength}</Typography>
                        ))}
                      </Paper>
                    </Grid>
                    
                    <Grid size={{ xs: 12, md: 4 }}>
                      <Paper sx={{ p: 2, backgroundColor: "#fff3e0" }}>
                        <Typography variant="h6" gutterBottom>
                          🔧 Improvements
                        </Typography>
                        {detailedFeedback.improvements?.map((improvement, idx) => (
                          <Typography key={idx} variant="body2">• {improvement}</Typography>
                        ))}
                      </Paper>
                    </Grid>
                    
                    <Grid size={{ xs: 12, md: 4 }}>
                      <Paper sx={{ p: 2, backgroundColor: "#e3f2fd" }}>
                        <Typography variant="h6" gutterBottom>
                          💡 Recommendations
                        </Typography>
                        {detailedFeedback.recommendations?.map((rec, idx) => (
                          <Typography key={idx} variant="body2">• {rec}</Typography>
                        ))}
                      </Paper>
                    </Grid>
                  </Grid>
                </Box>
              )}
            </CardContent>
          </Card>
        )}

        {/* Analytics Section */}
        <Grid container spacing={3} sx={{ mt: 2 }}>
          <Grid size={12}>
            <Card elevation={3}>
              <CardContent>
                <Box display="flex" alignItems="center" mb={2}>
                  <AnalyticsIcon color="primary" sx={{ mr: 1 }} />
                  <Typography variant="h5">Analytics & Insights</Typography>
                </Box>
                
      {analytics ? (
                  <Grid container spacing={3}>
                    {/* Score Overview */}
                    {analytics.averageScore > 0 && (
                      <Grid size={12}>
                        <Paper sx={{ p: 2, backgroundColor: "#e8f5e8" }}>
                          <Typography variant="h6" gutterBottom>
                            🏆 Overall Performance
                          </Typography>
                          <Box sx={{ display: "flex", alignItems: "center", gap: 2 }}>
                            <Typography variant="h3" color="primary">
                              {analytics.averageScore}/100
                            </Typography>
                            <Box>
                              <Typography variant="body1">
                                Average Score across {analytics.totalInterviews} interviews
                              </Typography>
                              <Typography variant="body2" color="text.secondary">
                                Latest scores: {analytics.recentScores?.map(s => s.score).join(", ")}
                              </Typography>
                            </Box>
                          </Box>
                        </Paper>
                      </Grid>
                    )}
                    
                    {/* Score Breakdown */}
                    {analytics.scoreBreakdown && Object.keys(analytics.scoreBreakdown).length > 0 && (
                      <Grid size={12}>
                        <Paper sx={{ p: 2, backgroundColor: "#f8f9fa" }}>
                          <Typography variant="h6" gutterBottom>
                            📊 Score Breakdown
                          </Typography>
                          <Grid container spacing={1}>
                            {Object.entries(analytics.scoreBreakdown).map(([category, score]) => (
                              <Grid size={{ xs: 6, md: 3 }} key={category}>
                                <Box sx={{ textAlign: "center", p: 1 }}>
                                  <Typography variant="body2" color="text.secondary">
                                    {category.replace(/([A-Z])/g, ' $1').replace(/^./, str => str.toUpperCase())}
                                  </Typography>
                                  <Typography variant="h6" color="primary">
                                    {score}/10
                                  </Typography>
                                </Box>
                              </Grid>
                            ))}
                          </Grid>
                        </Paper>
                      </Grid>
                    )}
                    
                    <Grid size={{ xs: 12, md: 6 }}>
                      <Paper sx={{ p: 2, backgroundColor: "#e8f5e8" }}>
                        <Typography variant="h6" gutterBottom>
                          📄 Resume Highlights
                        </Typography>
                        <Typography variant="body2" sx={{ whiteSpace: "pre-wrap" }}>
                          {analytics.resumeHighlights}
                        </Typography>
                      </Paper>
                    </Grid>
                    
                    <Grid size={{ xs: 12, md: 6 }}>
                      <Paper sx={{ p: 2, backgroundColor: "#e3f2fd" }}>
                        <Typography variant="h6" gutterBottom>
                          📊 Performance Summary
                        </Typography>
                        <Typography variant="body2" sx={{ whiteSpace: "pre-wrap" }}>
                          {analytics.performanceSummary}
                        </Typography>
                      </Paper>
                    </Grid>
                    
                    <Grid size={12}>
                      <Paper sx={{ p: 2, backgroundColor: "#fff3e0" }}>
                        <Typography variant="h6" gutterBottom>
                          💡 Improvement Suggestions
                        </Typography>
                        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}>
                          {(analytics.suggestions || []).map((suggestion, idx) => (
                            <Chip 
                              key={idx} 
                              label={suggestion} 
                              color="warning" 
                              variant="outlined"
                            />
                          ))}
                        </Box>
                      </Paper>
                    </Grid>
                    
                    {(analytics.pastFeedback || []).length > 0 && (
                      <Grid size={12}>
                        <Paper sx={{ p: 2, backgroundColor: "#f3e5f5" }}>
                          <Typography variant="h6" gutterBottom>
                            📚 Past Interview History
                          </Typography>
                          {(analytics.pastFeedback || []).map((interview, idx) => (
                            <Card key={idx} sx={{ mb: 2, cursor: "pointer" }} onClick={() => setSelectedInterview(interview)}>
                              <CardContent>
                                <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                  <Box>
                                    <Typography variant="h6">
                                      {interview.role} - {interview.duration} minutes
                                    </Typography>
                                    <Typography variant="body2" color="text.secondary">
                                      Date: {interview.date}
                                    </Typography>
                                    {interview.totalScore && (
                                      <Chip 
                                        label={`Score: ${interview.totalScore}/100`} 
                                        color="primary" 
                                        size="small"
                                        sx={{ mt: 1 }}
                                      />
                                    )}
                                  </Box>
                                  <Button variant="outlined" size="small">
                                    View Details
                                  </Button>
                                </Box>
                              </CardContent>
                            </Card>
                          ))}
                        </Paper>
                      </Grid>
                    )}
                  </Grid>
                ) : (
                  <Alert severity="info">
                    No analytics available yet. Complete an interview to see your performance insights!
                  </Alert>
                )}
              </CardContent>
            </Card>
          </Grid>
        </Grid>

        {/* Interview Details Modal */}
        <Dialog 
          open={!!selectedInterview} 
          onClose={() => setSelectedInterview(null)}
          maxWidth="md"
          fullWidth
        >
          <DialogTitle>
            <Typography variant="h5">
              📋 Interview Details - {selectedInterview?.role}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {selectedInterview?.date} • {selectedInterview?.duration} minutes
              {selectedInterview?.totalScore && ` • Score: ${selectedInterview.totalScore}/100`}
            </Typography>
          </DialogTitle>
          <DialogContent>
            {selectedInterview && (
              <Box>
                {/* Score Breakdown */}
                {selectedInterview.scores && (
                  <Box sx={{ mb: 3 }}>
                    <Typography variant="h6" gutterBottom>
                      📊 Score Breakdown
                    </Typography>
                    <Grid container spacing={1}>
                      {Object.entries(selectedInterview.scores).map(([category, score]) => (
                        <Grid size={{ xs: 6, md: 3 }} key={category}>
                          <Paper sx={{ p: 1, textAlign: "center" }}>
                            <Typography variant="body2" color="text.secondary">
                              {category.replace(/([A-Z])/g, ' $1').replace(/^./, str => str.toUpperCase())}
                            </Typography>
                            <Typography variant="h6" color="primary">
                              {score}/10
                            </Typography>
                          </Paper>
                        </Grid>
                      ))}
                    </Grid>
                  </Box>
                )}
                
                <Divider sx={{ my: 2 }} />
                
                {/* Questions and Answers */}
                <Typography variant="h6" gutterBottom>
                  💬 Interview Conversation
                </Typography>
                {(selectedInterview?.questions || []).map((question, idx) => (
                  <Box key={idx} sx={{ mb: 3 }}>
                    <Paper sx={{ p: 2, backgroundColor: "#e3f2fd", mb: 1 }}>
                      <Typography variant="subtitle2" color="primary">
                        Question {idx + 1}:
                      </Typography>
                      <Typography variant="body1">
                        {question}
                      </Typography>
                    </Paper>
                    <Paper sx={{ p: 2, backgroundColor: "#e8f5e8" }}>
                      <Typography variant="subtitle2" color="success.main">
                        Your Answer:
                      </Typography>
                      <Typography variant="body1">
                        {selectedInterview.answers?.[idx] || "No answer provided"}
                      </Typography>
                    </Paper>
                  </Box>
                ))}
                
                {/* Feedback */}
                {selectedInterview.feedback && (
                  <Box sx={{ mt: 3 }}>
                    <Divider sx={{ my: 2 }} />
                    <Typography variant="h6" gutterBottom>
                      🤖 AI Feedback
                    </Typography>
                    <Paper sx={{ p: 2, backgroundColor: "#f8f9fa" }}>
                      <Typography variant="body1" sx={{ whiteSpace: "pre-wrap" }}>
                        {selectedInterview.feedback}
                      </Typography>
                    </Paper>
                  </Box>
                )}
              </Box>
            )}
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setSelectedInterview(null)}>
              Close
            </Button>
          </DialogActions>
        </Dialog>

        {/* Snackbar for notifications */}
        <Snackbar
          open={snackbar.open}
          autoHideDuration={6000}
          onClose={handleCloseSnackbar}
        >
          <Alert 
            onClose={handleCloseSnackbar} 
            severity={snackbar.severity}
            sx={{ width: '100%' }}
          >
            {snackbar.message}
          </Alert>
        </Snackbar>
      </Box>
    </Box>
  );
}
export default Dashboard;
