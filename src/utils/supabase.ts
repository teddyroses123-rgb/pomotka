import { createClient } from '@supabase/supabase-js';
import { SiteContent } from '../types/content';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const supabase = supabaseUrl && supabaseKey 
  ? createClient(supabaseUrl, supabaseKey)
  : null;

export const saveContentToDatabase = async (content: SiteContent): Promise<boolean> => {
  if (!supabaseUrl) {
    console.warn('Supabase URL not configured, saving to localStorage only');
    return false;
  }

  const maxRetries = 3;
  const retryDelay = 2000; // 2 секунды между попытками
  
  // Сжимаем данные перед отправкой
  const compressedContent = JSON.stringify(content);
  console.log(`Content size: ${(compressedContent.length / 1024).toFixed(2)} KB`);

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      console.log(`Attempting to save content (attempt ${attempt}/${maxRetries})`);
      
      // Увеличиваем таймаут для больших данных
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 30000); // 30 секунд таймаут
      
      const response = await fetch(`${supabaseUrl}/functions/v1/save-content`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${supabaseKey}`,
        },
        signal: controller.signal,
        body: JSON.stringify({
          content,
          adminSecret: 'podmotka1122_admin_secret'
        }),
      });
      
      clearTimeout(timeoutId);

      if (!response.ok) {
        const errorText = await response.text();
        console.error(`Edge Function error (attempt ${attempt}):`, errorText);
        
        // Проверяем, можно ли повторить запрос
        const isRetryable = response.status >= 500 || 
                           response.status === 502 || 
                           response.status === 504 || 
                           response.status === 520 || 
                           response.status === 524 ||
                           textIncludes(errorText, ['statement timeout', '57014', 'gateway', 'timeout']);
        
        if (isRetryable) {
          if (attempt < maxRetries) {
            const delay = retryDelay * attempt; // Увеличиваем задержку с каждой попыткой
            console.log(`Retrying in ${delay}ms...`);
            await new Promise(resolve => setTimeout(resolve, delay));
            continue;
          }
        }
        return false;
      }

      const result = await response.json();
      if (!result.success) {
        console.error(`Save failed (attempt ${attempt}):`, result.error);
        
        // Check if the error is retryable
        if (result.error?.includes('statement timeout') || result.error?.includes('57014') || result.error?.includes('500 Internal Server Error')) {
          if (attempt < maxRetries) {
            console.log(`Retrying in ${retryDelay}ms...`);
            await new Promise(resolve => setTimeout(resolve, retryDelay));
            continue;
          }
        }
        return false;
      }

      console.log('Content saved to database successfully');
      return true;
    } catch (error) {
      console.error(`Error saving to database (attempt ${attempt}):`, error.message);
      
      if (attempt < maxRetries) {
        const delay = retryDelay * attempt;
        console.log(`Network error, retrying in ${delay}ms...`);
        await new Promise(resolve => setTimeout(resolve, delay));
        continue;
      }
      return false;
    }
  }

  console.error('All retry attempts failed');
  return false;
};

// Вспомогательная функция для проверки текста
const textIncludes = (text: string, keywords: string[]): boolean => {
  return keywords.some(keyword => text.toLowerCase().includes(keyword.toLowerCase()));
};

export const loadContentFromDatabase = async (): Promise<SiteContent | null> => {
  if (!supabase) {
    console.warn('Supabase not configured, loading from localStorage only');
    return null;
  }

  const maxRetries = 3;
  const retryDelay = 1000; // 1 second

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      console.log(`Attempting to load content (attempt ${attempt}/${maxRetries})`);
      
      const { data, error } = await supabase
        .from('site_content')
        .select('content')
        .eq('id', 'main')
        .single();

      if (error) {
        // Если записи нет, это нормально - вернем null
        if (error.code === 'PGRST116') {
          console.log('No content found in database, will use default');
          return null;
        }
        
        // Check if it's a retryable error
        if (error.code === '57014' || error.message?.includes('statement timeout') || error.message?.includes('timeout')) {
          if (attempt < maxRetries) {
            console.log(`Database timeout (attempt ${attempt}), retrying in ${retryDelay}ms...`);
            await new Promise(resolve => setTimeout(resolve, retryDelay));
            continue;
          }
        }
        
        console.error(`Error loading from database (attempt ${attempt}):`, error);
        if (attempt < maxRetries) {
          console.log(`Retrying in ${retryDelay}ms...`);
          await new Promise(resolve => setTimeout(resolve, retryDelay));
          continue;
        }
        return null;
      }

      console.log('Content loaded from database successfully');
      return data?.content || null;
    } catch (error) {
      console.error(`Error loading from database (attempt ${attempt}):`, error);
      
      if (attempt < maxRetries) {
        console.log(`Retrying in ${retryDelay}ms...`);
        await new Promise(resolve => setTimeout(resolve, retryDelay));
        continue;
      }
      return null;
    }
  }

  console.error('All retry attempts failed for loading content');
  return null;
};

export const loadBackgroundsFromDatabase = async (): Promise<Array<{id: string, name: string, css_value: string, preview_color: string}>> => {
  if (!supabase) {
    console.warn('Supabase not configured, using default backgrounds');
    return [
      { id: 'gradient-teal', name: 'Бирюзовый градиент', css_value: 'radial-gradient(circle at center, #14b8a6 0%, #0f766e 50%, #134e4a 100%)', preview_color: '#14b8a6' },
      { id: 'gradient-green', name: 'Зеленый градиент', css_value: 'radial-gradient(circle at center, #22c55e 0%, #16a34a 50%, #15803d 100%)', preview_color: '#22c55e' },
      { id: 'gradient-orange', name: 'Оранжево-коричневый градиент', css_value: 'radial-gradient(circle at center, #ea580c 0%, #c2410c 50%, #9a3412 100%)', preview_color: '#ea580c' }
    ];
  }

  try {
    const { data, error } = await supabase
      .from('backgrounds')
      .select('id, name, css_value, preview_color')
      .order('created_at', { ascending: true });

    if (error) {
      console.error('Error loading backgrounds from database:', error);
      return [];
    }

    return data || [];
  } catch (error) {
    console.error('Error loading backgrounds from database:', error);
    return [];
  }
};