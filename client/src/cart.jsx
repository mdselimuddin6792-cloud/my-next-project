import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

const STORAGE_KEY = 'myfood.cart.v1';
const CartContext = createContext(null);

const emptyCart = { restaurant: null, items: [] };

function loadCart() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyCart;
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.items)) return emptyCart;
    return {
      restaurant: parsed.restaurant || null,
      items: parsed.items
        .filter((item) => item && Number.isFinite(item.food_item_id) && item.quantity > 0)
        .map((item) => ({
          food_item_id: item.food_item_id,
          name: item.name,
          price: item.price,
          price_baisa: item.price_baisa,
          image_url: item.image_url || '',
          quantity: Math.min(50, Math.max(1, Number(item.quantity) || 1)),
        })),
    };
  } catch {
    return emptyCart;
  }
}

export function CartProvider({ children }) {
  const [cart, setCart] = useState(loadCart);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(cart));
    } catch {
      /* storage full or blocked: keep the in-memory cart */
    }
  }, [cart]);

  const addItem = useCallback((restaurant, item, quantity = 1) => {
    setCart((prev) => {
      const sameRestaurant = prev.restaurant && prev.restaurant.id === restaurant.id;
      const items = sameRestaurant ? [...prev.items] : [];
      const index = items.findIndex((row) => row.food_item_id === item.id);
      if (index >= 0) {
        items[index] = { ...items[index], quantity: Math.min(50, items[index].quantity + quantity) };
      } else {
        items.push({
          food_item_id: item.id,
          name: item.name,
          price: item.price,
          price_baisa: item.price_baisa,
          image_url: item.image_url || '',
          quantity: Math.min(50, Math.max(1, quantity)),
        });
      }
      return {
        restaurant: {
          id: restaurant.id,
          name: restaurant.name,
          is_open: restaurant.is_open,
          image_url: restaurant.image_url || '',
        },
        items,
      };
    });
  }, []);

  const setQuantity = useCallback((foodItemId, quantity) => {
    setCart((prev) => {
      if (quantity <= 0) {
        const items = prev.items.filter((row) => row.food_item_id !== foodItemId);
        return { restaurant: items.length ? prev.restaurant : null, items };
      }
      return {
        ...prev,
        items: prev.items.map((row) =>
          row.food_item_id === foodItemId ? { ...row, quantity: Math.min(50, quantity) } : row,
        ),
      };
    });
  }, []);

  const removeItem = useCallback((foodItemId) => {
    setCart((prev) => {
      const items = prev.items.filter((row) => row.food_item_id !== foodItemId);
      return { restaurant: items.length ? prev.restaurant : null, items };
    });
  }, []);

  const clear = useCallback(() => setCart(emptyCart), []);

  const value = useMemo(() => {
    const count = cart.items.reduce((sum, item) => sum + item.quantity, 0);
    const subtotalBaisa = cart.items.reduce((sum, item) => sum + item.price_baisa * item.quantity, 0);
    const quantityOf = (foodItemId) => {
      const row = cart.items.find((item) => item.food_item_id === foodItemId);
      return row ? row.quantity : 0;
    };
    return {
      cart,
      items: cart.items,
      restaurant: cart.restaurant,
      count,
      subtotal: Number((subtotalBaisa / 1000).toFixed(3)),
      subtotalBaisa,
      quantityOf,
      addItem,
      setQuantity,
      removeItem,
      clear,
      isFrom: (restaurantId) => cart.restaurant?.id === restaurantId,
    };
  }, [cart, addItem, setQuantity, removeItem, clear]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const context = useContext(CartContext);
  if (!context) throw new Error('useCart must be used inside CartProvider');
  return context;
}
