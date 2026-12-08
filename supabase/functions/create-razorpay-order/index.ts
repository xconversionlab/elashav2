import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function getEnvVar(key: string): string | undefined {
  if (typeof Deno !== 'undefined' && Deno.env) {
    return Deno.env.get(key);
  }
  if (typeof process !== 'undefined' && process.env) {
    return process.env[key];
  }
  return undefined;
}

export async function handler(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  try {
    const supabaseUrl = getEnvVar('SUPABASE_URL');
    const supabaseServiceKey = getEnvVar('SUPABASE_SERVICE_ROLE_KEY');
    const razorpayKeyId = getEnvVar('RAZORPAY_KEY_ID');
    const razorpayKeySecret = getEnvVar('RAZORPAY_KEY_SECRET');

    if (!supabaseUrl || !supabaseServiceKey) {
      return new Response(
        JSON.stringify({ error: 'Supabase environment configuration missing.' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (!razorpayKeyId || !razorpayKeySecret) {
      return new Response(
        JSON.stringify({
          error: 'Payment gateway is currently unavailable because Razorpay merchant credentials are not configured.',
          code: 'PAYMENT_GATEWAY_UNAVAILABLE',
        }),
        { status: 503, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(
        JSON.stringify({ error: 'Missing authorization header.' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const supabaseClient = createClient(supabaseUrl, supabaseServiceKey);
    const token = authHeader.replace('Bearer ', '');
    const { data: { user }, error: userError } = await supabaseClient.auth.getUser(token);

    if (userError || !user) {
      return new Response(
        JSON.stringify({ error: 'Unauthorized user session.' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Trigger cleanup of any expired reservations before processing new checkout
    try {
      await supabaseClient.rpc('cleanup_expired_stock_reservations');
    } catch (e) {
      console.warn('Cleanup expired reservations RPC warning:', e);
    }

    const body = await req.json();
    const { items, shipping_address, customer_notes } = body;

    if (!Array.isArray(items) || items.length === 0 || items.length > 50
      || items.some(item => !item || !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 99
        || Boolean(item.custom_design_id) === Boolean(item.variant_id))) {
      return new Response(JSON.stringify({ error: 'Invalid cart. Select valid pieces and quantities between 1 and 99.' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }
    const requiredFields = ['name', 'phone', 'email', 'address', 'city', 'state', 'zip', 'country'];
    if (!shipping_address || requiredFields.some(key => typeof shipping_address[key] !== 'string'
      || !shipping_address[key].trim() || shipping_address[key].length > 500)
      || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(shipping_address.email)
      || !/^(?:91)?[6-9]\d{9}$/.test(shipping_address.phone.replace(/\D/g, ''))
      || (shipping_address.country.trim().toLowerCase() === 'india' && !/^[1-9]\d{5}$/.test(shipping_address.zip.trim()))
      || (customer_notes != null && (typeof customer_notes !== 'string' || customer_notes.length > 2000))) {
      return new Response(JSON.stringify({ error: 'Please enter valid shipping and contact details.' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }
    const itemKeys = items.map(item => item.custom_design_id || item.variant_id);
    if (new Set(itemKeys).size !== itemKeys.length) {
      return new Response(JSON.stringify({ error: 'Duplicate cart lines. Please refresh your bag.' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    const { data: shippingSetting, error: shippingSettingError } = await supabaseClient
      .from('admin_settings')
      .select('value')
      .eq('key', 'shipping_fee_inr')
      .maybeSingle();
    const rawShippingFee = shippingSetting?.value;
    const shippingFee = rawShippingFee === null || rawShippingFee === undefined || String(rawShippingFee).trim() === ''
      ? Number.NaN
      : Number(rawShippingFee);
    if (shippingSettingError || !Number.isFinite(shippingFee) || shippingFee < 0) {
      throw new Error('SHIPPING_FEE_NOT_CONFIGURED: Store checkout is unavailable until a valid shipping fee is configured.');
    }

    let calculatedTotal = 0;
    const validatedOrderItems = [];
    const reservedVariants: { variant_id: string; quantity: number }[] = [];

    try {
      for (const item of items) {
        if (item.custom_design_id) {
          const { data: design, error: designError } = await supabaseClient
            .from('custom_designs')
            .select('id, user_id, price, garment_name, colour_name, size_label, status')
            .eq('id', item.custom_design_id)
            .single();

          if (designError || !design) {
            throw new Error('Custom design artwork record not found.');
          }
          if (design.user_id !== user.id) {
            throw new Error('Access denied to private custom design.');
          }

          if (design.status === 'rejected' || design.size_label === 'XS') throw new Error('This custom design is not available for purchase.');
          const unitPrice = Number(design.price);
          if (!Number.isFinite(unitPrice) || unitPrice <= 0) throw new Error('Invalid custom design price.');
          const qty = item.quantity;
          calculatedTotal += unitPrice * qty;

          validatedOrderItems.push({
            product_id: null,
            variant_id: null,
            custom_design_id: design.id,
            product_name: design.garment_name || 'Custom T-Shirt',
            size_label: design.size_label,
            colour_name: design.colour_name,
            quantity: qty,
            unit_price: unitPrice,
          });
        } else if (item.variant_id) {
          const qty = item.quantity;

          // Fetch variant details
          const { data: variant, error: variantError } = await supabaseClient
            .from('product_variants')
            .select('id, product_id, stock, price_override, product:products(name, price, is_published), size:sizes(label), colour:colours(name)')
            .eq('id', item.variant_id)
            .single();

          if (variantError || !variant || !(variant.product as { is_published?: boolean })?.is_published || (variant.size as { label?: string })?.label === 'XS' || (item.product_id && item.product_id !== variant.product_id)) {
            throw new Error('Product variant not found in catalogue.');
          }

          // Atomic reservation via PostgreSQL RPC function
          const { data: reserved, error: rpcError } = await supabaseClient.rpc('reserve_variant_stock', {
            p_variant_id: item.variant_id,
            p_quantity: qty,
          });

          if (rpcError || !reserved) {
            throw new Error(`Insufficient stock for ${(variant.product as { name?: string })?.name ?? 'product'}.`);
          }

          reservedVariants.push({ variant_id: item.variant_id, quantity: qty });

          const unitPrice = Number(variant.price_override ?? (variant.product as { price?: number })?.price ?? 0);
          if (!Number.isFinite(unitPrice) || unitPrice <= 0) throw new Error('Invalid variant price.');
          calculatedTotal += unitPrice * qty;

          validatedOrderItems.push({
            product_id: variant.product_id,
            variant_id: variant.id,
            custom_design_id: null,
            product_name: (variant.product as { name?: string })?.name ?? 'Piece',
            size_label: (variant.size as { label?: string })?.label ?? null,
            colour_name: (variant.colour as { name?: string })?.name ?? null,
            quantity: qty,
            unit_price: unitPrice,
          });
        }
      }

      const itemsSubtotal = calculatedTotal;
      const orderTotal = itemsSubtotal + shippingFee;
      const orderNumber = 'EL-' + crypto.randomUUID().replace(/-/g, '').slice(0, 16).toUpperCase();
      const amountInPaise = Math.round(orderTotal * 100);
      if (!Number.isSafeInteger(amountInPaise) || amountInPaise <= 0) throw new Error('Invalid order amount.');

      // Call Razorpay API to create order
      const razorpayRes = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: {
          'Authorization': 'Basic ' + btoa(`${razorpayKeyId}:${razorpayKeySecret}`),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: amountInPaise,
          currency: 'INR',
          receipt: orderNumber,
          notes: { user_id: user.id, order_number: orderNumber },
        }),
      });

      if (!razorpayRes.ok) {
        const errorText = await razorpayRes.text();
        throw new Error('Razorpay order creation failed: ' + errorText);
      }

      const rzpData = await razorpayRes.json();
      const razorpayOrderId = rzpData.id;
      const reservationExpiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

      const { data: newOrder, error: orderInsertError } = await supabaseClient
        .from('orders')
        .insert({
          user_id: user.id,
          order_number: orderNumber,
          status: 'pending',
          payment_status: 'pending',
          total: orderTotal,
          shipping_amount: shippingFee,
          shipping_address,
          customer_notes: customer_notes || null,
          razorpay_order_id: razorpayOrderId,
          stock_reserved: true,
          reservation_expires_at: reservationExpiresAt,
        })
        .select('id')
        .single();

      if (orderInsertError || !newOrder) {
        throw new Error('Failed to record order: ' + orderInsertError?.message);
      }

      const itemsToInsert = validatedOrderItems.map(item => ({
        order_id: newOrder.id,
        ...item,
      }));

      const { error: itemsInsertError } = await supabaseClient
        .from('order_items')
        .insert(itemsToInsert);

      if (itemsInsertError) {
        await supabaseClient.from('orders').delete().eq('id', newOrder.id);
        throw new Error('Failed to record order items: ' + itemsInsertError.message);
      }

      return new Response(
        JSON.stringify({
          key_id: razorpayKeyId,
          razorpay_order_id: razorpayOrderId,
          internal_order_id: newOrder.id,
          order_number: orderNumber,
          amount: amountInPaise,
          total: orderTotal,
          items_subtotal: itemsSubtotal,
          shipping_fee: shippingFee,
          currency: 'INR',
          reservation_expires_at: reservationExpiresAt,
          prefill: {
            name: shipping_address?.name || '',
            email: shipping_address?.email || user.email || '',
            contact: shipping_address?.phone || '',
          },
        }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    } catch (err) {
      // Rollback reserved stock using atomic release_variant_stock
      for (const res of reservedVariants) {
        try {
          await supabaseClient.rpc('release_variant_stock', {
            p_variant_id: res.variant_id,
            p_quantity: res.quantity,
          });
        } catch (e) {
          console.error('Error rolling back stock:', e);
        }
      }
      throw err;
    }
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : 'Checkout order creation failed.' }),
      { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
}

if (typeof Deno !== 'undefined' && Deno.env) {
  serve(handler);
}
