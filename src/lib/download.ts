/** Save text as a file through a temporary object URL (no server involved). */
export function downloadText(fileName: string, text: string, type = 'application/json'): void {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.append(link)
  link.click()
  link.remove()
  // revoke after the click has been handled
  setTimeout(() => URL.revokeObjectURL(url), 0)
}
