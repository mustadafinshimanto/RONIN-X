# RONIN-X — Update Log (v1.2 beta)

## Recent Fixes & Improvements

### 1. Enhanced User Interface
- **Fixed Terminal Text Wrapping:** Removed the fixed-width `╔═══╗` box structure that caused alignment and splitting issues.
- **Modernized Tool Display:** Introduced a clean, high-fidelity line-prefix layout (`┌──`, `│`, `└──`) that allows text to wrap naturally without breaking the box outline.
- **Dynamic Prompt:** Added current directory tracking in the prompt (`.../RONIN-X/cli ❯ `), minimizing path length automatically when navigating deep trees.
- **Dynamic Spinner:** The thinking spinner now alternates its title text every 2.5 seconds (`Thinking`, `Analyzing`, `Refining`, `Searching`, `Processing`, `Scanning`) for a sleek, premium experience.

### 2. Streamlined AI Response & Background Thoughts
- **Background Filtering:** Intercepted and filtered conversational thinking text/CoT thoughts from being printed to the terminal when calling tools.
- **Separated Reasoning from Answer:** All thinking steps are fully hidden from view. If the model does not call any tools, the final answer is printed cleanly.

### 3. Smart System Prompt Updates
- **Improved Context Management:** Trimmed down system prompts to be clear and direct, eliminating meta-reasoning logic and reducing conversational confusion for smaller models like Qwen-9B.

### 4. Search Tool Optimization
- **Fixed Web Search:** Updated the default DuckDuckGo scraper from the Lite interface to the robust **DuckDuckGo HTML** interface.
- **Enhanced Regex Parser:** Rebuilt the results parsing logic in `web.js` to correctly extract titles, snippet details, and exact direct URLs.
