export function normalizeCourseName(name: string): string | null {
  if (!name) return null;
  const lower = name.toLowerCase().trim();
  
  if (lower.includes("pc") || lower.includes("laptop")) {
    return null;
  }
  
  if (lower.includes("python")) {
    if (lower.includes("3") || lower.includes("lvl 3") || lower.includes("level 3")) {
      return "Advanced Programming Using Python (Level 3)";
    }
    if (lower.includes("2") || lower.includes("lvl 2") || lower.includes("level 2")) {
      return "Intermediate Programming Using Python (Level 2)";
    }
    // Base/intro or explicitly level 1
    return "Introduction to Programming Using Python (Level 1)";
  }
  
  if (lower.includes("iot")) {
    return "IOT (Level 1)";
  }
  
  if (lower.includes("flutter")) {
    return "Flutter";
  }
  
  if (lower.includes("gis")) {
    return "GIS (Geographic Information Systems)";
  }
  
  // Title Case fallback
  return name.trim().replace(
    /\w\S*/g,
    (txt) => txt.charAt(0).toUpperCase() + txt.substring(1).toLowerCase()
  );
}
