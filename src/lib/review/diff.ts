export type FilePatch = {
  filename: string;
  patch: string;  
};

export function splitDiffByFile(diff: string): FilePatch[] {
  const lines = diff.replaceAll("\r\n", "\n").split("\n");     
  const patches: FilePatch[] = [];
  let current: { filename: string; lines: string[] } | null = null;

  for (const line of lines) {
    if (line.startsWith("diff --git ")) {
      
      if (current) {
        patches.push({ filename: current.filename, patch: current.lines.join("\n") });
      }
      
      const filename = line.slice(line.lastIndexOf(" b/") + 3);
      current = { filename, lines: [line] };
    } else if (current) {
      current.lines.push(line);  
    }
  }


  if (current) {
    patches.push({ filename: current.filename, patch: current.lines.join("\n") });
  }

  return patches;
}
