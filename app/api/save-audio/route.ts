import { type NextRequest, NextResponse } from "next/server"
import { writeFile, mkdir } from "fs/promises"
import { join } from "path"
import { existsSync } from "fs"

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData()
    const audioFile = formData.get("audio") as Blob

    if (!audioFile) {
      return NextResponse.json({ error: "No audio file provided" }, { status: 400 })
    }

    // Create audios directory if it doesn't exist
    const audiosDir = join(process.cwd(), "audios")
    if (!existsSync(audiosDir)) {
      await mkdir(audiosDir, { recursive: true })
    }

    // Generate filename with timestamp
    const timestamp = new Date().toISOString().replace(/[:.]/g, "-")
    const filename = `recording-${timestamp}.webm`
    const filepath = join(audiosDir, filename)

    // Convert blob to buffer and save
    const buffer = Buffer.from(await audioFile.arrayBuffer())
    await writeFile(filepath, buffer)

    return NextResponse.json({
      success: true,
      filename,
      path: `/audios/${filename}`,
    })
  } catch (error) {
    console.error("[v0] Error saving audio:", error)
    return NextResponse.json({ error: "Failed to save audio file" }, { status: 500 })
  }
}
