"use client"

import { useState, useRef } from "react"
import { Button } from "@/components/ui/button"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import {
  ChevronDown,
  Plus,
  Calendar,
  Languages,
  Clock,
  Mic,
  ListChecks,
  Users,
  Bell,
  Copy,
  MoreHorizontal,
  ThumbsUp,
  ThumbsDown,
  Sparkles,
  ArrowUp,
  X,
  CheckCircle2,
  Trash2,
  CircleDashed,
} from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"

export default function MedicalDocumentationUI() {
  const [activeTab, setActiveTab] = useState("note")
  const [showTasks, setShowTasks] = useState(true)
  const [isRecording, setIsRecording] = useState(false)
  const [recordingTime, setRecordingTime] = useState(0)
  const mediaRecorderRef = useRef<MediaRecorder | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const timerRef = useRef<NodeJS.Timeout | null>(null)
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [noteContent, setNoteContent] = useState({
    paragraph1:
      "Reports need to discontinue hemodialysis session due to bathroom needs. Experiencing hypotension during treatment. Requires assessment of procedure for safe temporary disconnection and blood pressure management.",
    paragraph2: "Vital signs: hypotension noted during dialysis session",
    paragraph3:
      "Plan: review protocol for temporary treatment interruption, monitor blood pressure, assess fluid removal rate adjustments",
  })
  const [isCreatingSession, setIsCreatingSession] = useState(false)
  const [sessionId, setSessionId] = useState<string | null>(null)
  const [recordingId, setRecordingId] = useState<string | null>(null)
  const [transcriptText, setTranscriptText] = useState<string>("")
  const [searchResults, setSearchResults] = useState<any[]>([])

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const mediaRecorder = new MediaRecorder(stream)
      mediaRecorderRef.current = mediaRecorder
      chunksRef.current = []

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          chunksRef.current.push(event.data)
        }
      }

      mediaRecorder.onstop = async () => {
        const blob = new Blob(chunksRef.current, { type: "audio/mp3" })

        // Send to server to save locally
        const formData = new FormData()
        formData.append("audio", blob)

        try {
          const response = await fetch("/api/save-audio", {
            method: "POST",
            body: formData,
          })

          const result = await response.json()

          if (result.success) {
            console.log("[v0] Audio saved successfully:", result.filename)
          } else {
            console.error("[v0] Failed to save audio:", result.error)
          }

          // Call transcription API
          await handleTranscription(blob)
        } catch (error) {
          console.error("[v0] Error uploading audio:", error)
          alert("Failed to upload recording")
        }

        // Stop all tracks
        stream.getTracks().forEach((track) => track.stop())
      }

      mediaRecorder.start()
      setIsRecording(true)
      setRecordingTime(0)

      // Start timer
      timerRef.current = setInterval(() => {
        setRecordingTime((prev) => prev + 1)
      }, 1000)
    } catch (error) {
      console.error("Error accessing microphone:", error)
      alert("Unable to access microphone. Please check your permissions.")
    }
  }

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop()
      setIsRecording(false)

      if (timerRef.current) {
        clearInterval(timerRef.current)
      }
    }
  }

  const handleTranscription = async (audioBlob: Blob) => {
    if (!sessionId) {
      alert("Please create a session first")
      return
    }

    const apiBaseUrl = process.env.NEXT_PUBLIC_HEIDI_API_BASE_URL
    const apiToken = process.env.NEXT_PUBLIC_HEIDI_API_TOKEN

    try {
      // Step 1: Initialize audio transcription
      console.log("[v0] Initializing transcription...")
      const initResponse = await fetch(
        `${apiBaseUrl}/api/v2/ml-scribe/open-api/sessions/${sessionId}/restful-segment-transcription`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiToken}`,
          },
        },
      )

      if (!initResponse.ok) {
        throw new Error("Failed to initialize transcription")
      }

      const initData = await initResponse.json()
      const recordingId = initData.recording_id
      setRecordingId(recordingId)
      console.log("[v0] Recording ID:", recordingId)

      // Step 2: Upload audio to transcribe
      console.log("[v0] Uploading audio...")
      const formData = new FormData()
      formData.append("file", audioBlob, "audio.mp3")
      formData.append("index", "0")

      const uploadResponse = await fetch(
        `${apiBaseUrl}/api/v2/ml-scribe/open-api/sessions/${sessionId}/restful-segment-transcription/${recordingId}:transcribe`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiToken}`,
          },
          body: formData,
        },
      )

      if (!uploadResponse.ok) {
        throw new Error("Failed to upload audio")
      }

      console.log("[v0] Audio uploaded successfully")

      // Step 3: Retrieve transcript
      console.log("[v0] Retrieving transcript...")
      const transcriptResponse = await fetch(
        `${apiBaseUrl}/api/v2/ml-scribe/open-api/sessions/${sessionId}/transcript`,
        {
          method: "GET",
          headers: {
            Authorization: `Bearer ${apiToken}`,
          },
        },
      )

      if (!transcriptResponse.ok) {
        throw new Error("Failed to retrieve transcript")
      }

      const transcriptData = await transcriptResponse.json()
      console.log("[v0] Transcript:", transcriptData)

      const transcript = transcriptData.transcript || transcriptData.text || ""
      setTranscriptText(transcript)
      setNoteContent({
        paragraph1: transcript,
        paragraph2: "",
        paragraph3: "",
      })

      console.log("[v0] Searching RAG API...")
      const ragApiUrl = process.env.NEXT_PUBLIC_RAG_API_BASE_URL
      const searchResponse = await fetch(`${ragApiUrl}/search`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ query: transcript }),
      })

      if (!searchResponse.ok) {
        throw new Error("Failed to search RAG API")
      }

      const searchData = await searchResponse.json()
      console.log("[v0] Search results:", searchData)
      setSearchResults(searchData.results || searchData || [])

      alert("Transcription and search completed successfully!")
    } catch (error) {
      console.error("[v0] Transcription error:", error)
      alert("Failed to transcribe audio: " + (error instanceof Error ? error.message : "Unknown error"))
    }
  }

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60)
    const secs = seconds % 60
    return `${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`
  }

  const handleNewSession = async () => {
    setIsCreatingSession(true)

    try {
      const apiBaseUrl = process.env.NEXT_PUBLIC_HEIDI_API_BASE_URL
      const apiToken = process.env.NEXT_PUBLIC_HEIDI_API_TOKEN

      const response = await fetch(`${apiBaseUrl}/api/v2/ml-scribe/open-api/sessions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiToken}`,
        },
      })

      if (response.ok) {
        const data = await response.json()
        setSessionId(data.session_id)

        // Clear the note content
        setNoteContent({
          paragraph1: "",
          paragraph2: "",
          paragraph3: "",
        })
        console.log("[v0] New session created successfully with ID:", data.session_id)
      } else {
        console.error("[v0] Failed to create session:", response.status)
      }
    } catch (error) {
      console.error("[v0] Error creating session:", error)
    } finally {
      setIsCreatingSession(false)
    }
  }

  return (
    <div className="flex h-screen bg-background">
      {/* Left Sidebar */}
      <aside
        className={`w-[196px] bg-[#F5F3F0] border-r border-[#E5E1DB] flex flex-col ${sidebarOpen ? "" : "hidden"}`}
      >
        {/* User Profile */}
        <div className="p-3 border-b border-[#E5E1DB]">
          <div className="flex items-center gap-2 mb-3">
            <Avatar className="h-8 w-8 bg-[#3D3731] text-white">
              <AvatarFallback className="bg-[#3D3731] text-white text-xs">SN</AvatarFallback>
            </Avatar>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-1">
                <span className="text-sm font-medium text-[#3D3731] truncate">Salen Nhean</span>
                <ChevronDown className="h-3 w-3 text-[#7A7268] flex-shrink-0" />
              </div>
              <p className="text-xs text-[#7A7268] truncate">salennhean@gma...</p>
            </div>
            <Button variant="ghost" size="icon" className="h-6 w-6 flex-shrink-0">
              <Copy className="h-3.5 w-3.5 text-[#7A7268]" />
            </Button>
          </div>

          <Button
            onClick={handleNewSession}
            disabled={isCreatingSession}
            className="w-full bg-[#3D3731] hover:bg-[#2D2721] text-white h-8 text-sm"
          >
            <Plus className="h-4 w-4 mr-1" />
            {isCreatingSession ? "Creating..." : "New session"}
          </Button>

          <Button variant="ghost" size="icon" className="mt-2 h-7 w-7">
            <Bell className="h-4 w-4 text-[#7A7268]" />
          </Button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 flex flex-col overflow-hidden">
        {/* Header */}
        <header className="h-14 border-b border-border bg-background flex items-center justify-between px-6">
          <div className="flex items-center gap-3">
            <Users className="h-5 w-5 text-muted-foreground" />
            <h1 className="text-base font-medium text-foreground">Add patient details</h1>
            <Button variant="ghost" size="icon" className="h-7 w-7">
              <Trash2 className="h-4 w-4 text-destructive" />
            </Button>
          </div>
          <div className="flex items-center gap-2">
            <Button className="bg-[#3D3731] hover:bg-[#2D2721] text-white h-8 text-sm">
              <Sparkles className="h-3.5 w-3.5 mr-1.5" />
              Create
            </Button>
            <Button variant="outline" className="h-8 text-sm bg-transparent">
              <Mic className="h-4 w-4 mr-1.5" />
              Resume
            </Button>
          </div>
        </header>

        {/* Sub-header */}
        <div className="border-b border-border bg-background px-6 py-3">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
                <Calendar className="h-4 w-4" />
                <span>Today 12:15PM</span>
              </div>
              <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
                <Languages className="h-4 w-4" />
                <span>English</span>
              </div>
              <Badge className="bg-[#7C7AF5] hover:bg-[#6C6AE5] text-white h-6 text-xs">
                <Plus className="h-3 w-3 mr-1" />
                14 days
              </Badge>
            </div>
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
                <Clock className="h-4 w-4" />
                <span>{isRecording ? formatTime(recordingTime) : "00:34"}</span>
              </div>
              <Button
                variant="outline"
                className={`h-8 text-sm ${isRecording ? "bg-red-50 border-red-300" : "bg-transparent"}`}
                onClick={isRecording ? stopRecording : startRecording}
              >
                <Mic className={`h-3.5 w-3.5 mr-1.5 ${isRecording ? "text-red-600" : ""}`} />
                {isRecording ? "Stop Recording" : "Start Recording"}
                <div className="flex gap-0.5 ml-2">
                  <div
                    className={`w-1 h-3 rounded-full ${isRecording ? "bg-red-600 animate-pulse" : "bg-destructive"}`}
                  ></div>
                  <div
                    className={`w-1 h-3 rounded-full ${isRecording ? "bg-red-600 animate-pulse" : "bg-destructive"}`}
                    style={{ animationDelay: "0.1s" }}
                  ></div>
                  <div
                    className={`w-1 h-3 rounded-full ${isRecording ? "bg-red-600 animate-pulse" : "bg-destructive"}`}
                    style={{ animationDelay: "0.2s" }}
                  ></div>
                  <div
                    className={`w-1 h-3 rounded-full ${isRecording ? "bg-red-600 animate-pulse" : "bg-destructive"}`}
                    style={{ animationDelay: "0.3s" }}
                  ></div>
                  <div
                    className={`w-1 h-3 rounded-full ${isRecording ? "bg-red-600 animate-pulse" : "bg-destructive"}`}
                    style={{ animationDelay: "0.4s" }}
                  ></div>
                </div>
                <ChevronDown className="h-3.5 w-3.5 ml-1.5" />
              </Button>
            </div>
          </div>

          {/* Tabs */}
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              className={`h-8 text-sm ${activeTab === "context" ? "bg-muted" : ""}`}
              onClick={() => setActiveTab("context")}
            >
              <CircleDashed className="h-4 w-4 mr-1.5" />
              Context
            </Button>
            <Button
              variant="ghost"
              className={`h-8 text-sm ${activeTab === "transcript" ? "bg-muted" : ""}`}
              onClick={() => setActiveTab("transcript")}
            >
              <svg className="h-4 w-4 mr-1.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M9 9v6M15 9v6M12 3v18" />
              </svg>
              Transcript
            </Button>
            <Button
              variant="ghost"
              className={`h-8 text-sm ${activeTab === "note" ? "bg-muted" : ""}`}
              onClick={() => setActiveTab("note")}
            >
              <svg className="h-4 w-4 mr-1.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                <path d="M9 3v18M15 3v18M3 9h18M3 15h18" />
              </svg>
              Note
            </Button>
            <Button variant="ghost" size="icon" className="h-8 w-8">
              <Plus className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {/* Content Area */}
        <div className="flex-1 flex overflow-hidden">
          {/* Main Content Area */}
          <div className="flex-1 overflow-y-auto">
            {/* Toolbar */}
            <div className="border-b border-border bg-background px-6 py-2 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="outline" className="h-8 text-sm bg-transparent">
                      <svg
                        className="h-4 w-4 mr-1.5"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                      >
                        <rect x="3" y="3" width="18" height="18" rx="2" />
                        <path d="M9 3v18M15 3v18M3 9h18M3 15h18" />
                      </svg>
                      Select a template
                      <ChevronDown className="h-3 w-3 ml-1" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent>
                    <DropdownMenuItem>Goldilocks</DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>

                <div className="flex items-center gap-2 px-3 py-1.5 bg-muted rounded-md">
                  <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
                  </svg>
                  <span className="text-sm font-medium">Goldilocks</span>
                </div>

                <Button variant="ghost" size="icon" className="h-8 w-8">
                  <MoreHorizontal className="h-4 w-4" />
                </Button>
              </div>

              {/* Tab Content */}
              {activeTab === "note" && (
                <>
                  {/* Note Content */}
                  <div className="p-6 max-w-4xl">
                    <div className="prose prose-sm max-w-none">
                      {noteContent.paragraph1 && (
                        <p className="text-sm leading-relaxed text-foreground mb-4 whitespace-pre-wrap">
                          {noteContent.paragraph1}
                        </p>
                      )}

                      {noteContent.paragraph2 && (
                        <p className="text-sm leading-relaxed text-foreground mb-4">{noteContent.paragraph2}</p>
                      )}

                      {noteContent.paragraph3 && (
                        <p className="text-sm leading-relaxed text-foreground">{noteContent.paragraph3}</p>
                      )}
                    </div>

                    {/* Feedback */}
                    <div className="flex items-center gap-2 mt-8 pt-4 border-t border-border">
                      <Button variant="ghost" size="icon" className="h-8 w-8">
                        <ThumbsUp className="h-4 w-4" />
                      </Button>
                      <Button variant="ghost" size="icon" className="h-8 w-8">
                        <ThumbsDown className="h-4 w-4" />
                      </Button>

                      <div className="ml-auto flex items-center gap-4 text-xs text-muted-foreground">
                        <div className="flex items-center gap-1.5">
                          <Sparkles className="h-3.5 w-3.5" />
                          <span>Personalisation off</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <CheckCircle2 className="h-3.5 w-3.5 text-green-600" />
                          <span>0/0 codes</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <ListChecks className="h-3.5 w-3.5 text-green-600" />
                          <span>3/3 tasks</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </>
              )}

              {activeTab === "context" && (
                <div className="p-6">
                  <p className="text-sm text-muted-foreground">Context content here...</p>
                </div>
              )}

              {activeTab === "transcript" && (
                <div className="p-6">
                  <p className="text-sm text-muted-foreground">Transcript content here...</p>
                </div>
              )}
            </div>
          </div>

          {/* Right Sidebar - Tasks */}
          {showTasks && (
            <aside className="w-[380px] border-l border-border bg-[#FAFAF9] flex flex-col">
              <div className="flex items-center justify-between p-4 border-b border-border">
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-semibold">Tasks</h2>
                  <Badge variant="secondary" className="text-xs bg-[#E5E1DB] text-[#7A7268]">
                    Beta
                  </Badge>
                </div>
                <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setShowTasks(false)}>
                  <X className="h-4 w-4" />
                </Button>
              </div>

              <div className="flex-1 overflow-y-auto p-4">
                <div className="space-y-3">
                  {/* tasks.map((task) => (
                    <div key={task.id} className="flex gap-3 p-3 bg-white rounded-lg border border-border">
                      <CheckCircle2 className="h-5 w-5 text-green-600 flex-shrink-0 mt-0.5" />
                      <p className="text-sm text-foreground leading-relaxed">{task.text}</p>
                    </div>
                  )) */}
                </div>

                <Button variant="ghost" className="w-full justify-start h-9 text-sm text-muted-foreground mt-3">
                  <Plus className="h-4 w-4 mr-2" />
                  New task
                </Button>

                {searchResults.length > 0 && (
                  <div className="mt-6 pt-6 border-t border-border">
                    <h3 className="text-sm font-semibold mb-3">Related Documents</h3>
                    <div className="space-y-2">
                      {searchResults.map((result: any, index: number) => (
                        <a
                          key={index}
                          href={result.link || result.doc_link || "#"}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="block p-3 bg-white rounded-lg border border-border hover:border-primary transition-colors"
                        >
                          <p className="text-sm font-medium text-foreground mb-1">
                            {result.title || `Document ${index + 1}`}
                          </p>
                          {result.description && (
                            <p className="text-xs text-muted-foreground line-clamp-2">{result.description}</p>
                          )}
                          {result.score && (
                            <p className="text-xs text-muted-foreground mt-1">
                              Relevance: {(result.score * 100).toFixed(0)}%
                            </p>
                          )}
                        </a>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="p-4 border-t border-border">
                <p className="text-xs text-muted-foreground text-center">Stale tasks will be archived in 30 days</p>
              </div>
            </aside>
          )}
        </div>

        {/* Bottom Input */}
        <div className="border-t border-border bg-background">
          <div className="px-6 py-2 bg-[#FFF4E6] border-b border-[#FFE0B2] text-sm text-[#E65100] flex items-center justify-center gap-2">
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="12" r="10" />
              <path d="M12 8v4M12 16h.01" />
            </svg>
            <span>Review your note before use to ensure it accurately represents the visit</span>
          </div>

          <div className="px-6 py-4 flex items-center gap-3">
            <div className="flex-1 relative">
              <div className="absolute left-3 top-1/2 -translate-y-1/2">
                <Sparkles className="h-4 w-4 text-muted-foreground" />
              </div>
              <Input placeholder="Ask Heidi to do anything..." className="pl-10 pr-10 h-10 bg-white" />
              <Button variant="ghost" size="icon" className="absolute right-1 top-1/2 -translate-y-1/2 h-8 w-8">
                <Mic className="h-4 w-4 text-muted-foreground" />
              </Button>
            </div>
            <Button size="icon" className="h-10 w-10 bg-[#3D3731] hover:bg-[#2D2721] rounded-full">
              <ArrowUp className="h-5 w-5 text-white" />
            </Button>

            <div className="flex items-center gap-2 text-xs text-muted-foreground ml-2">
              <span>Tutorials</span>
              <span className="font-medium">28%</span>
              <div className="w-12 h-1.5 bg-muted rounded-full overflow-hidden">
                <div className="w-[28%] h-full bg-green-500 rounded-full"></div>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  )
}
