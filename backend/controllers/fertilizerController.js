import FertilizerReport from '../models/FertilizerReport.js';
import { generateChatResponse } from '../services/openRouterService.js';
import Field from '../models/Field.js';
import { getLanguageInstruction } from '../utils/language.js';

const buildSystemPrompt = (unit, fieldAreaAcres) => {
  const areaContext = fieldAreaAcres
    ? `and also give the total required for the ${fieldAreaAcres} acre field`
    : '';
  return `You are an expert agronomist AI specialized in Indian agriculture. Based on the user's crop and soil details, recommend the most effective fertilizer available in Indian markets.
Return the output STRICTLY in the following JSON format. Ensure all cost estimates are realistic for India and strictly formatted in Indian Rupees (₹), NOT dollars.
{
  "RecommendedFertilizer": "EXACT Indian brand name ONLY (e.g., IFFCO NPK 20-20-0-13, Coromandel Gromor)",
  "Reason": "Provide a detailed explanation of why this specific brand/mix is suitable for the soil conditions.",
  "Quantity": "Provide the quantity required per ${unit} ${areaContext} (e.g., 50 kg per ${unit})",
  "ApplicationMethod": "e.g., Broadcasting",
  "Frequency": "e.g., Twice a month",
  "Precautions": ["precaution 1", "precaution 2"],
  "OrganicAlternatives": "Provide a detailed list of specific organic options available in India (e.g., Patanjali Vermicompost, Tata Rallis Neem Cake, Jeevamrutha). Explain how to prepare or apply them.",
  "EstimatedCost": "Provide the estimated cost per ${unit} ${areaContext} in ₹ (e.g., ₹1,200 per ${unit})"
}`;
};

// @desc    Get fertilizer recommendation
// @route   POST /api/fertilizer/recommend
// @access  Private
const recommendFertilizer = async (req, res) => {
  try {
    const { fieldId, crop, soilType, growthStage, nitrogenLevel, phosphorusLevel, potassiumLevel, area, areaUnit, language } = req.body;

    const safeUnit = areaUnit === 'hectare' ? 'hectare' : 'acre';
    let fieldAreaAcres = Number(area) > 0 ? Number(area) : undefined;

    let n = nitrogenLevel, p = phosphorusLevel, k = potassiumLevel, st = soilType, c = crop;
    if (fieldId) {
      const field = await Field.findOne({ _id: fieldId, user: req.user._id });
      if (!field) {
        return res.status(404).json({ message: 'Field not found' });
      }
      if (field.soilType !== undefined && field.soilType !== null) {
        st = field.soilType;
      }
      if (field.currentCrop !== undefined && field.currentCrop !== null) {
        c = field.currentCrop;
      }
      if (field.area !== undefined && field.area !== null && Number(field.area) > 0) {
        fieldAreaAcres = Number(field.area);
      }
      if (field.latestSoilStatus?.lastUpdated) {
        if (field.latestSoilStatus.nitrogen !== undefined && field.latestSoilStatus.nitrogen !== null) {
          n = field.latestSoilStatus.nitrogen;
        }
        if (field.latestSoilStatus.phosphorus !== undefined && field.latestSoilStatus.phosphorus !== null) {
          p = field.latestSoilStatus.phosphorus;
        }
        if (field.latestSoilStatus.potassium !== undefined && field.latestSoilStatus.potassium !== null) {
          k = field.latestSoilStatus.potassium;
        }
      }
    }

    const dynamicSystemPrompt = `${buildSystemPrompt(safeUnit, fieldAreaAcres)}\n${getLanguageInstruction(language, { jsonValuesOnly: true })}`;

    const prompt = `Please recommend a fertilizer based on these conditions:
      Crop: ${c}
      Soil Type: ${st}
      Growth Stage: ${growthStage}
      Field Area: ${fieldAreaAcres ? `${fieldAreaAcres} acres` : 'Not specified'}
      Preferred Output Unit: per ${safeUnit}
      Nitrogen Level (N): ${n}
      Phosphorus Level (P): ${p}
      Potassium Level (K): ${k}`;

    const aiResponseText = await generateChatResponse([{ role: 'user', content: prompt }], dynamicSystemPrompt);
    
    let aiData;
    try {
      // Clean up potential markdown formatting and strip ALL asterisks/hashes
      let cleanedText = aiResponseText.replace(/```json/gi, '').replace(/```/gi, '').replace(/[*#]/g, '').trim();
      aiData = JSON.parse(cleanedText);
    } catch (parseError) {
      console.error('Failed to parse AI response:', aiResponseText);
      return res.status(500).json({ message: 'Failed to process AI response' });
    }

    const report = await FertilizerReport.create({
      user: req.user._id,
      crop: c, soilType: st, growthStage, nitrogenLevel: n, phosphorusLevel: p, potassiumLevel: k,
      area: fieldAreaAcres,
      areaUnit: safeUnit,
      recommendedFertilizer: aiData.RecommendedFertilizer,
      reason: aiData.Reason,
      quantity: aiData.Quantity,
      applicationMethod: aiData.ApplicationMethod,
      frequency: aiData.Frequency,
      precautions: aiData.Precautions,
      organicAlternatives: aiData.OrganicAlternatives,
      estimatedCost: aiData.EstimatedCost,
    });

    res.status(201).json(report);
  } catch (error) {
    console.error('Fertilizer Recommendation Error:', error);
    res.status(500).json({ message: error.message || 'Server Error' });
  }
};

// @desc    Get fertilizer recommendation history
// @route   GET /api/fertilizer/history
// @access  Private
const getFertilizerHistory = async (req, res) => {
  try {
    const history = await FertilizerReport.find({ user: req.user._id }).sort({ createdAt: -1 });
    res.json(history);
  } catch (error) {
    res.status(500).json({ message: 'Server Error' });
  }
};

// @desc    Delete fertilizer recommendation
// @route   DELETE /api/fertilizer/:id
// @access  Private
const deleteFertilizerRecommendation = async (req, res) => {
  try {
    const report = await FertilizerReport.findOneAndDelete({ _id: req.params.id, user: req.user._id });
    if (!report) return res.status(404).json({ message: 'Report not found' });
    res.json({ message: 'Report removed' });
  } catch (error) {
    res.status(500).json({ message: 'Server Error' });
  }
};

export { recommendFertilizer, getFertilizerHistory, deleteFertilizerRecommendation };
