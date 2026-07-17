import os
import json
from google import genai
from google.genai import types

# API Key for Gemini. Set via environment variable.
GEMINI_API_KEY = os.environ.get("GEMINI_API_KEY", "")

if GEMINI_API_KEY:
    client = genai.Client(api_key=GEMINI_API_KEY)
    gemini_enabled = True
else:
    gemini_enabled = False
    client = None

def generate_insights_from_gemini(features: dict, ml_predictions: dict) -> dict:
    """
    Automate water quality insights using Google's Gemini API.
    """
    if not gemini_enabled:
        return {
            "error": "Gemini API key not configured. Set GEMINI_API_KEY environment variable.",
            "status": "offline"
        }

    prompt = f"""
    You are an expert environmental scientist and water quality analyst.
    Analyze the following real-time sensor reading and machine learning predictions.
    Provide a concise, 3-sentence automated insight report on the water quality, identifying any risks,
    potential sources of contamination, and recommended immediate actions.

    Current Sensor Readings:
    - pH: {features.get('ph', 'N/A')}
    - Turbidity: {features.get('turbidity', 'N/A')} NTU
    - TDS: {features.get('tds', 'N/A')} mg/L
    - Dissolved Oxygen (DO): {features.get('do2', 'N/A')} mg/L
    - Temperature: {features.get('temp', 'N/A')} °C
    - Chlorine: {features.get('chlorine', 'N/A')} mg/L

    Machine Learning Analysis:
    - Health Risk Prediction: {ml_predictions.get('health', {}).get('prediction', 'Unknown')}
    - Anomaly Detected: {ml_predictions.get('anomaly', {}).get('detected', False)}
    - Anomaly Type: {ml_predictions.get('anomaly', {}).get('anomaly_type', 'None')}

    Format your response as a JSON object with the following schema:
    {{
        "summary": "One sentence overall summary of the water quality.",
        "analysis": "One sentence explaining the primary concern or observation based on parameters.",
        "action": "One sentence recommending an immediate action or maintenance."
    }}
    Do not wrap the response in markdown blocks (e.g. ```json). Just return the raw JSON text.
    """

    try:
        response = client.models.generate_content(
            model='gemini-2.0-flash',
            contents=prompt,
            config=types.GenerateContentConfig(
                response_mime_type='application/json',
            )
        )
        
        # New SDK returns a structured response, text is in response.text
        text = response.text.strip()
        parsed_response = json.loads(text)
        
        return {
            "status": "success",
            "gemini_insights": parsed_response
        }
    except Exception as e:
        # Check for exhaustion in the new SDK
        error_str = str(e)
        if "429" in error_str or "RESOURCE_EXHAUSTED" in error_str:
            return {
                "status": "error",
                "error": "Gemini API quota exceeded. Falling back to local ML insights."
            }
        return {
            "status": "error",
            "error": error_str
        }
