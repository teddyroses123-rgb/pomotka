import { SiteContent } from '../types/content';
import { defaultContent } from '../data/defaultContent';
import { saveContentToDatabase, loadContentFromDatabase } from './supabase';

// Debounce функция для отложенного сохранения
let saveTimeout: NodeJS.Timeout | null = null;
const SAVE_DELAY = 2000; // 2 секунды задержки

const STORAGE_KEY = 'siteContent';

export const saveContent = async (content: SiteContent, immediate: boolean = false): Promise<void> => {
  try {
    // Всегда сохраняем в localStorage как основное хранилище
    localStorage.setItem(STORAGE_KEY, JSON.stringify(content));
    console.log('Content saved to localStorage');
    
    // Если не требуется немедленное сохранение, используем debounce
    if (!immediate) {
      if (saveTimeout) {
        clearTimeout(saveTimeout);
      }
      
      saveTimeout = setTimeout(async () => {
        console.log('Debounced save to database...');
        const dbSaved = await saveContentToDatabase(content);
        if (dbSaved) {
          console.log('Content saved to database (debounced)');
          // Уведомляем об успешном сохранении
          window.dispatchEvent(new CustomEvent('contentSaved', { detail: { success: true } }));
        } else {
          console.log('Database save failed (debounced), but localStorage save succeeded');
          window.dispatchEvent(new CustomEvent('contentSaved', { detail: { success: false } }));
        }
      }, SAVE_DELAY);
    } else {
      // Немедленное сохранение
      const dbSaved = await saveContentToDatabase(content);
      if (dbSaved) {
        console.log('Content saved to database (immediate)');
        window.dispatchEvent(new CustomEvent('contentSaved', { detail: { success: true } }));
      } else {
        console.log('Database save failed (immediate), but localStorage save succeeded');
        window.dispatchEvent(new CustomEvent('contentSaved', { detail: { success: false } }));
      }
    }
    
  } catch (error) {
    console.error('Error in saveContent:', error);
    // В случае ошибки все равно пытаемся сохранить в localStorage
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(content));
      console.log('Fallback: Content saved to localStorage only');
    } catch (localError) {
      console.error('Failed to save to localStorage:', localError);
      window.dispatchEvent(new CustomEvent('contentSaved', { detail: { success: false, error: localError.message } }));
    }
  }
};

export const loadContent = async (forceFromDB: boolean = false): Promise<SiteContent> => {
  try {
    // Сначала пытаемся загрузить из базы данных
    if (!forceFromDB) {
      const dbContent = await loadContentFromDatabase();
      if (dbContent) {
        console.log('Content loaded from database');
        const fixedContent = fixBlockOrder(dbContent);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(fixedContent));
        return fixedContent;
      }
    }

    // Если в базе нет данных, пытаемся загрузить из localStorage
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      console.log('Content loaded from localStorage');
      const content = JSON.parse(saved);
      return fixBlockOrder(content);
    }

    // Если нигде нет данных, используем defaultContent
    console.log('Using default Ukrainian content');
    const ukrainianContent = fixBlockOrder(defaultContent);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(ukrainianContent));
    
    // Сохраняем в базу данных в фоне
    saveContentToDatabase(ukrainianContent).catch(console.error);
    
    return ukrainianContent;
  } catch (error) {
    console.error('Error in loadContent:', error);
    const ukrainianContent = fixBlockOrder(defaultContent);
    console.log('Fallback: Using Ukrainian default content');
    return ukrainianContent;
  }
};

// Функция для исправления порядка блоков
const fixBlockOrder = (content: SiteContent): SiteContent => {
  console.log('🔧 ИСПРАВЛЯЕМ ПОРЯДОК БЛОКОВ');
  console.log('Текущие блоки:', content.blocks.map(b => ({ id: b.id, title: b.title, order: b.order, type: b.type })));
  
  const reorderedBlocks = content.blocks.map(block => {
    // Системные блоки с фиксированным порядком
    if (block.id === 'hero') return { ...block, order: 1 };
    if (block.id === 'features') return { ...block, order: 2 };
    if (block.id === 'modules') return { ...block, order: 3 };
    if (block.id === 'can-module') return { ...block, order: 4 }; // Сохраняем все остальные свойства
    if (block.id === 'analog-module') return { ...block, order: 5 }; // Сохраняем все остальные свойства  
    if (block.id === 'ops-module') return { ...block, order: 6 }; // Сохраняем все остальные свойства
    
    // Специальная проверка для блока АБС по названию
    if (block.title && (block.title.includes('АБС') || block.title.includes('абс'))) {
      console.log(`🎯 НАЙДЕН БЛОК АБС: "${block.title}" - устанавливаем order = 7`);
      return { ...block, order: 7, type: 'custom' };
    }
    
    // Пользовательские блоки - между OPS (6) и видео (50)
    if (block.type === 'custom') {
      const customBlocks = content.blocks.filter(b => b.type === 'custom');
      const customIndex = customBlocks.findIndex(b => b.id === block.id);
      const newOrder = 7 + customIndex;
      console.log(`📦 Пользовательский блок "${block.title}" (${block.id}): ${block.order} -> ${newOrder}`);
      return { ...block, order: newOrder };
    }
    
    // Видео и контакты в конце
    if (block.id === 'videos') return { ...block, order: 50 };
    if (block.id === 'contacts') return { ...block, order: 51 };
    
    // Остальные блоки сохраняют свой порядок
    return block;
  });
  
  console.log('✅ Новый порядок блоков:', reorderedBlocks.map(b => ({ id: b.id, title: b.title, order: b.order, type: b.type })));
  
  return {
    ...content,
    blocks: reorderedBlocks
  };
};

export const loadContentSync = (): SiteContent => {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      const content = JSON.parse(saved);
      return fixBlockOrder(content);
    }
  } catch (error) {
    console.error('Error loading content:', error);
  }
  return fixBlockOrder(defaultContent);
};

export const resetContent = (): SiteContent => {
  localStorage.removeItem(STORAGE_KEY);
  // Принудительно сохраняем новый украинский контент
  const ukrainianContent = fixBlockOrder(defaultContent);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(ukrainianContent));
  
  // Также обновляем базу данных
  if (typeof window !== 'undefined') {
    saveContentToDatabase(ukrainianContent).catch(console.error);
  }
  return ukrainianContent;
};

export const exportContent = (): string => {
  const content = loadContent();
  return JSON.stringify(content, null, 2);
};

export const importContent = (jsonString: string): SiteContent => {
  try {
    const content = JSON.parse(jsonString);
    saveContent(content);
    return content;
  } catch (error) {
    console.error('Error importing content:', error);
    throw new Error('Invalid JSON format');
  }
};