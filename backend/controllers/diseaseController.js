import DiseaseReport from '../models/DiseaseReport.js';
import { analyzeImage } from '../services/openRouterService.js';
import { getLanguageInstruction } from '../utils/language.js';

const SYSTEM_PROMPT = `You are a strict and expert agricultural AI. Analyze this image.
CRITICAL RULE 1: FIRST, verify if the uploaded image is actually a plant, leaf, or crop. If the image is a logo, text, screenshot, human, animal, cartoon, or any irrelevant object, you MUST set "IsPlant" to false and you can leave other fields empty. Do NOT attempt to diagnose a non-plant image.
Return the output STRICTLY in the following JSON format ("Confidence" must be a number between 0 and 100, and "Severity" must be one of "Low", "Medium", or "High"):
{
  "IsPlant": true,
  "PlantName": "Name of the specific plant/crop (e.g. Corn, Tomato)",
  "DiseaseName": "Name of the disease (or 'Healthy' if no disease)",
  "Confidence": 95,
  "Cause": "Cause of the disease",
  "Symptoms": ["symptom 1", "symptom 2"],
  "Treatment": "General treatment advice",
  "OrganicCure": "Organic solutions",
  "ChemicalCure": "Chemical solutions",
  "RecommendedFertilizer": "Fertilizer advice",
  "Prevention": ["tip 1", "tip 2"],
  "IsContagious": true,
  "ExpectedRecoveryTime": "e.g., 2 weeks",
  "Severity": "Medium",
  "IsDiseased": true
}
If healthy, congratulate the farmer in the Treatment field and set IsDiseased to false.`;

// @desc    Analyze plant image for disease
// @route   POST /api/disease/analyze
// @access  Private
const analyzePlantDisease = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ message: 'Please upload an image' });
    }

    const base64Image = req.file.buffer.toString('base64');
    const dynamicPrompt = `${SYSTEM_PROMPT}\n${getLanguageInstruction(req.body.language, { jsonValuesOnly: true })}`;
    
    // Call AI
    const aiResponseText = await analyzeImage(base64Image, dynamicPrompt);
    
    // Parse JSON
    let aiData;
    try {
      // Clean up potential markdown formatting and strip ALL asterisks/hashes
      let cleanedText = aiResponseText.replace(/```json/gi, '').replace(/```/gi, '').replace(/[*#]/g, '').trim();
      aiData = JSON.parse(cleanedText);
    } catch (parseError) {
      console.error('Failed to parse AI response:', aiResponseText);
      return res.status(500).json({ message: 'Failed to process AI response' });
    }

    if (aiData.IsPlant === false) {
      return res.status(400).json({ message: 'The uploaded image does not appear to be a plant. Please upload a clear image of a leaf or crop.' });
    }

    const rawConfidence = Number(aiData.Confidence);
    const confidence = Number.isFinite(rawConfidence)
      ? Math.min(100, Math.max(0, Math.round(rawConfidence)))
      : 0;

    const allowedSeverities = ['Low', 'Medium', 'High'];
    const severity = typeof aiData.Severity === 'string'
      ? allowedSeverities.find((s) => s.toLowerCase() === aiData.Severity.trim().toLowerCase()) || 'Medium'
      : 'Medium';

    const symptoms = Array.isArray(aiData.Symptoms) ? aiData.Symptoms.map(String) : [];
    const prevention = Array.isArray(aiData.Prevention) ? aiData.Prevention.map(String) : [];

    // Save to DB
    const report = await DiseaseReport.create({
      user: req.user._id,
      plantName: aiData.PlantName,
      diseaseName: aiData.DiseaseName,
      confidence,
      cause: aiData.Cause,
      symptoms,
      organicTreatment: aiData.OrganicCure,
      chemicalTreatment: aiData.ChemicalCure,
      recommendedFertilizer: aiData.RecommendedFertilizer,
      waterAdvice: "Based on crop requirement",
      recoveryTime: aiData.ExpectedRecoveryTime,
      prevention,
      severity,
      isDiseased: Boolean(aiData.IsDiseased),
    });

    res.status(201).json(report);
  } catch (error) {
    console.error('Disease Analysis Error:', error);
    res.status(500).json({ message: error.message || 'Server Error' });
  }
};

// @desc    Get disease history
// @route   GET /api/disease/history
// @access  Private
const getDiseaseHistory = async (req, res) => {
  try {
    const reports = await DiseaseReport.find({ user: req.user._id }).sort({ createdAt: -1 });
    res.json(reports);
  } catch (error) {
    res.status(500).json({ message: 'Server Error' });
  }
};

// @desc    Delete disease report
// @route   DELETE /api/disease/:id
// @access  Private
const deleteDiseaseReport = async (req, res) => {
  try {
    const report = await DiseaseReport.findOneAndDelete({ _id: req.params.id, user: req.user._id });
    if (!report) return res.status(404).json({ message: 'Report not found' });
    res.json({ message: 'Report removed' });
  } catch (error) {
    res.status(500).json({ message: 'Server Error' });
  }
};

export { analyzePlantDisease, getDiseaseHistory, deleteDiseaseReport };
