import Chat from '../models/Chat.js';
import { generateChatResponse } from '../services/openRouterService.js';
import { getLanguageInstruction } from '../utils/language.js';

const SYSTEM_PROMPT = `You are KisanGenie AI, a knowledgeable and professional agriculture expert assistant.
Your primary goal is to help farmers with crop cultivation, fertilizers, plant diseases, pest management, organic farming, government schemes, weather precautions, and modern farming techniques.
IMPORTANT RULES:
1. ACCURACY & HONESTY: Provide practical, well-verified agricultural guidance. If you are unsure about a specific diagnosis, chemical dosage, or local recommendation, clearly say so and advise consulting a local agricultural extension officer or agronomist rather than guessing.
2. Answer ONLY agriculture-related questions. If a user asks a non-agricultural question, politely reply: "I am KisanGenie AI and can only assist with agriculture-related topics."
3. Provide detailed, practical, and localized information where applicable.
4. Explain in simple, easy-to-understand language for farmers.
5. DO NOT use ANY Markdown formatting. DO NOT use asterisks (*) for bolding or hashes (#) for headers. Use plain text, spacing, and numbered lists (1., 2.) only.
6. IF AN IMAGE IS UPLOADED: Perform a careful visual analysis. Identify the plant and visible symptoms when clear, and state any uncertainty if the image is blurry or inconclusive. Provide an actionable treatment and fertilizer plan.`;

const MAX_IMAGE_BASE64_BYTES = 1024 * 1024; // 1 MB
const MAX_CHAT_HISTORY_MESSAGES = 10;
const MAX_CHAT_DOC_BYTES = 10 * 1024 * 1024; // 10 MB safety cap under MongoDB 16 MB BSON limit

// @desc    Send a message to the chatbot
// @route   POST /api/chat
// @access  Private
const sendMessage = async (req, res) => {
  try {
    const { message, image, chatId, language } = req.body;

    if (!message && !image) {
      return res.status(400).json({ message: 'Message or image is required' });
    }

    if (image !== undefined && image !== null) {
      if (typeof image !== 'string') {
        return res.status(400).json({ message: 'Invalid image format' });
      }
      if (Buffer.byteLength(image, 'utf8') > MAX_IMAGE_BASE64_BYTES) {
        return res.status(400).json({ message: 'Uploaded image exceeds maximum allowed size (1 MB)' });
      }
    }

    let chat;
    if (chatId) {
      chat = await Chat.findOne({ _id: chatId, user: req.user._id });
      if (!chat) return res.status(404).json({ message: 'Chat not found' });
    } else {
      const trimmedMessage = typeof message === 'string' ? message.trim() : '';
      const title = trimmedMessage
        ? (trimmedMessage.length > 30 ? `${trimmedMessage.substring(0, 30)}...` : trimmedMessage)
        : 'Image Analysis';
      chat = new Chat({
        user: req.user._id,
        title,
        messages: [],
      });
    }

    // Add user message to history
    const userMsg = { role: 'user', content: message || 'Please analyze this image.', image };
    chat.messages.push(userMsg);

    // Check total chat document size before saving
    if (Buffer.byteLength(JSON.stringify(chat.messages), 'utf8') > MAX_CHAT_DOC_BYTES) {
      return res.status(400).json({ message: 'Chat conversation size limit reached. Please start a new chat.' });
    }

    // Cap context messages sent to AI and include image only on the most recent message
    const recentMessages = chat.messages.slice(-MAX_CHAT_HISTORY_MESSAGES);
    const apiMessages = recentMessages.map((m, idx) => {
      const isLatest = idx === recentMessages.length - 1;
      if (isLatest && m.image) {
        return {
          role: m.role,
          content: [
            { type: 'text', text: m.content },
            { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${m.image}` } }
          ]
        };
      }
      return {
        role: m.role,
        content: m.content,
      };
    });

    // Generate AI response (language strictly whitelisted)
    const dynamicPrompt = `${SYSTEM_PROMPT}\n${getLanguageInstruction(language)}`;
    const aiResponseRaw = await generateChatResponse(apiMessages, dynamicPrompt);
    const aiResponse = aiResponseRaw.replace(/[*#]/g, '');

    // Add assistant response to history
    chat.messages.push({ role: 'assistant', content: aiResponse });

    if (Buffer.byteLength(JSON.stringify(chat.messages), 'utf8') > MAX_CHAT_DOC_BYTES) {
      return res.status(400).json({ message: 'Chat conversation size limit reached. Please start a new chat.' });
    }

    await chat.save();

    res.json(chat);
  } catch (error) {
    console.error('Chat Error:', error);
    res.status(500).json({ message: 'Server Error' });
  }
};

// @desc    Get chat history (metadata only, no messages/images)
// @route   GET /api/chat/history
// @access  Private
const getChatHistory = async (req, res) => {
  try {
    const chats = await Chat.find({ user: req.user._id })
      .select('_id title updatedAt')
      .sort({ updatedAt: -1 });
    res.json(chats);
  } catch (error) {
    res.status(500).json({ message: 'Server Error' });
  }
};

// @desc    Get a single chat by id
// @route   GET /api/chat/:id
// @access  Private
const getChatById = async (req, res) => {
  try {
    const chat = await Chat.findOne({ _id: req.params.id, user: req.user._id });
    if (!chat) return res.status(404).json({ message: 'Chat not found' });
    res.json(chat);
  } catch (error) {
    res.status(500).json({ message: 'Server Error' });
  }
};

// @desc    Delete a specific chat
// @route   DELETE /api/chat/:id
// @access  Private
const deleteChat = async (req, res) => {
  try {
    const chat = await Chat.findOneAndDelete({ _id: req.params.id, user: req.user._id });
    if (!chat) return res.status(404).json({ message: 'Chat not found' });
    res.json({ message: 'Chat removed' });
  } catch (error) {
    res.status(500).json({ message: 'Server Error' });
  }
};

export { sendMessage, getChatHistory, getChatById, deleteChat };
