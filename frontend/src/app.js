const { createApp, ref, computed, onMounted } = Vue;

createApp({
  setup() {
    // 状态
    const menuItems = ref([]);
    const categories = ref([]);
    const selectedCategory = ref('全部');
    const cart = ref([]);
    const showCart = ref(false);
    const showOrderForm = ref(false);
    const showAdmin = ref(false);
    const loading = ref(false);
    const message = ref('');
    const messageType = ref('');

    // 客户信息
    const customerInfo = ref({
      note: '',
      deliveryTime: ''
    });

    // 管理表单
    const editingItem = ref(null);
    const adminForm = ref({
      name: '',
      category: '',
      description: '',
      image: '🍽️',
      ingredients: ''
    });
    const imagePreview = ref('');
    const uploadingImage = ref(false);
    const fileInput = ref(null);
    const commonEmojis = ['🍗', '🥘', '🍖', '🍳', '🐟', '🦪', '🥒', '🍄', '🍚', '🍛', '🥣', '🍲', '🥗', '🍜', '🍝', '🍤', '🥟', '🍱', '🍣', '🥡'];

    // API 基础 URL（生产环境使用相对路径，开发环境可修改为 http://localhost:3000/api）
    const API_URL = '/api';

    // 获取菜单
    const fetchMenu = async () => {
      try {
        const response = await axios.get(`${API_URL}/menu`);
        menuItems.value = response.data.data;
      } catch (error) {
        showMessage('获取菜单失败', 'error');
      }
    };

    // 获取分类
    const fetchCategories = async () => {
      try {
        const response = await axios.get(`${API_URL}/categories`);
        categories.value = ['全部', ...response.data.data];
      } catch (error) {
        console.error('获取分类失败:', error);
      }
    };

    // 过滤后的菜品
    const filteredItems = computed(() => {
      if (selectedCategory.value === '全部') {
        return menuItems.value;
      }
      return menuItems.value.filter(item => item.category === selectedCategory.value);
    });

    // 购物车商品总数
    const cartItemCount = computed(() => {
      return cart.value.reduce((total, item) => total + item.quantity, 0);
    });

    // 添加到购物车
    const addToCart = (item) => {
      const existingItem = cart.value.find(cartItem => cartItem.id === item.id);
      if (existingItem) {
        existingItem.quantity++;
      } else {
        cart.value.push({
          id: item.id,
          name: item.name,
          quantity: 1
        });
      }
      showMessage(`已添加 ${item.name}`, 'success');
    };

    // 从购物车移除
    const removeFromCart = (itemId) => {
      const index = cart.value.findIndex(item => item.id === itemId);
      if (index > -1) {
        cart.value.splice(index, 1);
      }
    };

    // 增加数量
    const increaseQuantity = (item) => {
      item.quantity++;
    };

    // 减少数量
    const decreaseQuantity = (item) => {
      if (item.quantity > 1) {
        item.quantity--;
      } else {
        removeFromCart(item.id);
      }
    };

    // 清空购物车
    const clearCart = () => {
      cart.value = [];
    };

    // 提交订单
    const submitOrder = async () => {
      if (cart.value.length === 0) {
        showMessage('购物车为空', 'error');
        return;
      }

      loading.value = true;

      try {
        const orderData = {
          note: customerInfo.value.note,
          deliveryTime: customerInfo.value.deliveryTime,
          items: cart.value.map(item => ({
            id: item.id,
            quantity: item.quantity
          }))
        };

        const response = await axios.post(`${API_URL}/order`, orderData);
        
        if (response.data.success) {
          showMessage('订单提交成功！邮件已发送', 'success');
          clearCart();
          showOrderForm.value = false;
          customerInfo.value = { note: '', deliveryTime: '' };
        } else {
          showMessage(response.data.message || '订单提交失败', 'error');
        }
      } catch (error) {
        showMessage('订单提交失败，请稍后重试', 'error');
      } finally {
        loading.value = false;
      }
    };

    // 打开管理界面
    const openAdmin = () => {
      editingItem.value = null;
      adminForm.value = { name: '', category: '', description: '', image: '🍽️', ingredients: '' };
      showAdmin.value = true;
    };

    // 编辑菜品
    const editItem = (item) => {
      editingItem.value = item;
      adminForm.value = {
        name: item.name,
        category: item.category,
        description: item.description,
        image: item.image,
        ingredients: item.ingredients || ''
      };
      imagePreview.value = item.image && item.image.startsWith('/uploads/') ? item.image : '';
    };

    // 保存菜品
    const saveItem = async () => {
      if (!adminForm.value.name || !adminForm.value.category) {
        showMessage('请填写菜品名称和分类', 'error');
        return;
      }

      loading.value = true;
      try {
        if (editingItem.value) {
          // 更新
          await axios.put(`${API_URL}/menu/${editingItem.value.id}`, adminForm.value);
          showMessage('菜品更新成功', 'success');
        } else {
          // 新增
          await axios.post(`${API_URL}/menu`, adminForm.value);
          showMessage('菜品添加成功', 'success');
        }
        await fetchMenu();
        await fetchCategories();
        editingItem.value = null;
        adminForm.value = { name: '', category: '', description: '', image: '🍽️', ingredients: '' };
        imagePreview.value = '';
      } catch (error) {
        showMessage('操作失败', 'error');
      } finally {
        loading.value = false;
      }
    };

    // 删除菜品
    const deleteItem = async (id) => {
      if (!confirm('确定要删除这道菜吗？')) return;
      
      loading.value = true;
      try {
        await axios.delete(`${API_URL}/menu/${id}`);
        showMessage('菜品删除成功', 'success');
        await fetchMenu();
        await fetchCategories();
      } catch (error) {
        showMessage('删除失败', 'error');
      } finally {
        loading.value = false;
      }
    };

    // 触发文件选择
    const triggerFileInput = () => {
      fileInput.value && fileInput.value.click();
    };

    // 选择 emoji
    const selectEmoji = (emoji) => {
      adminForm.value.image = emoji;
      imagePreview.value = '';
    };

    // 处理图片上传
    const handleImageUpload = async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      uploadingImage.value = true;
      try {
        const formData = new FormData();
        formData.append('image', file);
        const response = await axios.post(`${API_URL}/upload`, formData, {
          headers: { 'Content-Type': 'multipart/form-data' }
        });
        if (response.data.success) {
          adminForm.value.image = response.data.url;
          imagePreview.value = response.data.url;
          showMessage('图片上传成功', 'success');
        }
      } catch (error) {
        showMessage('图片上传失败', 'error');
      } finally {
        uploadingImage.value = false;
        e.target.value = '';
      }
    };

    // 取消编辑
    const cancelEdit = () => {
      editingItem.value = null;
      adminForm.value = { name: '', category: '', description: '', image: '🍽️', ingredients: '' };
      imagePreview.value = '';
    };

    // 显示消息
    const showMessage = (msg, type = 'info') => {
      message.value = msg;
      messageType.value = type;
      setTimeout(() => {
        message.value = '';
      }, 3000);
    };

    // 初始化
    onMounted(() => {
      fetchMenu();
      fetchCategories();
    });

    return {
      menuItems,
      categories,
      selectedCategory,
      cart,
      showCart,
      showOrderForm,
      showAdmin,
      loading,
      message,
      messageType,
      customerInfo,
      editingItem,
      adminForm,
      imagePreview,
      uploadingImage,
      fileInput,
      commonEmojis,
      filteredItems,
      cartItemCount,
      addToCart,
      removeFromCart,
      increaseQuantity,
      decreaseQuantity,
      clearCart,
      submitOrder,
      openAdmin,
      editItem,
      saveItem,
      deleteItem,
      triggerFileInput,
      handleImageUpload,
      selectEmoji,
      cancelEdit
    };
  },

  template: `
    <div class="app-container">
      <!-- 顶部导航 -->
      <header class="header">
        <div class="header-content">
          <h1 class="logo">🍽️ 美味点餐</h1>
          <div class="header-actions">
            <a class="ai-btn" href="/ai/" target="_blank">🤖 AI生成菜谱</a>
            <button class="admin-btn" @click="openAdmin">⚙️ 管理菜谱</button>
            <div class="cart-btn" @click="showCart = !showCart">
              <span class="cart-icon">🛒</span>
              <span class="cart-badge" v-if="cartItemCount > 0">{{ cartItemCount }}</span>
            </div>
          </div>
        </div>
      </header>

      <!-- 消息提示 -->
      <div v-if="message" :class="['message', messageType]">
        {{ message }}
      </div>

      <!-- 主内容区 -->
      <main class="main-content">
        <!-- 分类筛选 -->
        <div class="category-filter">
          <button 
            v-for="category in categories" 
            :key="category"
            :class="['category-btn', { active: selectedCategory === category }]"
            @click="selectedCategory = category"
          >
            {{ category }}
          </button>
        </div>

          <!-- 菜品列表 -->
        <div class="menu-grid">
          <div v-for="item in filteredItems" :key="item.id" class="menu-card">
            <div class="menu-image">
              <img v-if="item.image && item.image.startsWith('/uploads/')" :src="item.image" class="menu-img" :alt="item.name">
              <span v-else>{{ item.image }}</span>
            </div>
            <div class="menu-info">
              <div class="menu-header">
                <h3>{{ item.name }}</h3>
                <span class="category-tag">{{ item.category }}</span>
              </div>
              <p class="description">{{ item.description }}</p>
              <p v-if="item.ingredients" class="ingredients">
                <strong>原料：</strong>{{ item.ingredients }}
              </p>
              <div class="menu-footer">
                <button class="add-btn" @click="addToCart(item)">+ 加入订单</button>
              </div>
            </div>
          </div>
        </div>
      </main>

      <!-- 购物车侧边栏 -->
      <transition name="slide">
        <div v-if="showCart" class="cart-sidebar" @click.self="showCart = false">
          <div class="cart-panel">
            <div class="cart-header">
              <h2>我的订单</h2>
              <button class="close-btn" @click="showCart = false">✕</button>
            </div>

            <div v-if="cart.length === 0" class="empty-cart">
              <p>订单是空的</p>
              <p class="hint">快去选购美食吧！</p>
            </div>

            <div v-else class="cart-items">
              <div v-for="item in cart" :key="item.id" class="cart-item">
                <div class="item-info">
                  <h4>{{ item.name }}</h4>
                </div>
                <div class="quantity-control">
                  <button @click="decreaseQuantity(item)">−</button>
                  <span>{{ item.quantity }}</span>
                  <button @click="increaseQuantity(item)">+</button>
                </div>
              </div>

              <div class="cart-footer">
                <button class="clear-btn" @click="clearCart">清空订单</button>
                <button class="checkout-btn" @click="showOrderForm = true">提交订单</button>
              </div>
            </div>
          </div>
        </div>
      </transition>

      <!-- 订单表单弹窗 -->
      <transition name="fade">
        <div v-if="showOrderForm" class="modal-overlay">
          <div class="modal-content">
            <div class="modal-header">
              <h2>确认订单</h2>
              <button class="close-btn" @click="showOrderForm = false">✕</button>
            </div>

            <form @submit.prevent="submitOrder" class="order-form">
              <div class="form-group">
                <label>到家时间</label>
                <input 
                  v-model="customerInfo.deliveryTime" 
                  type="text" 
                  placeholder="请输入预计到家时间（选填）"
                >
              </div>

              <div class="form-group">
                <label>备注</label>
                <textarea 
                  v-model="customerInfo.note" 
                  rows="3" 
                  placeholder="请输入特殊要求（选填）"
                ></textarea>
              </div>

              <div class="order-summary">
                <h3>订单内容</h3>
                <div v-for="item in cart" :key="item.id" class="summary-item">
                  <span>{{ item.name }} x{{ item.quantity }}</span>
                </div>
              </div>

              <button type="submit" class="submit-btn" :disabled="loading">
                {{ loading ? '提交中...' : '提交订单' }}
              </button>
            </form>
          </div>
        </div>
      </transition>

      <!-- 管理界面弹窗 -->
      <transition name="fade">
        <div v-if="showAdmin" class="modal-overlay">
          <div class="modal-content admin-modal">
            <div class="modal-header">
              <h2>管理菜谱</h2>
              <button class="close-btn" @click="showAdmin = false">✕</button>
            </div>

            <div class="admin-content">
              <!-- 添加/编辑表单 -->
              <div class="admin-form-section">
                <h3>{{ editingItem ? '编辑菜品' : '添加新菜品' }}</h3>
                <div class="form-group">
                  <label>菜品名称 *</label>
                  <input v-model="adminForm.name" type="text" placeholder="如：宫保鸡丁">
                </div>

                <div class="form-group">
                  <label>分类 *</label>
                  <input v-model="adminForm.category" type="text" placeholder="如：热菜、凉菜、主食">
                </div>

                <div class="form-group">
                  <label>描述</label>
                  <textarea v-model="adminForm.description" rows="2" placeholder="菜品描述"></textarea>
                </div>

                <div class="form-group">
                  <label>原料</label>
                  <textarea v-model="adminForm.ingredients" rows="2" placeholder="如：鸡肉、花生米、辣椒、葱姜蒜"></textarea>
                </div>

                <div class="form-group">
                  <label>菜品图片</label>
                  <div class="image-upload-area" @click="triggerFileInput">
                    <img v-if="imagePreview" :src="imagePreview" class="upload-preview" alt="预览">
                    <span v-else-if="adminForm.image && !adminForm.image.startsWith('/uploads/')" class="emoji-preview">{{ adminForm.image }}</span>
                    <div v-else class="upload-placeholder">
                      <span class="upload-icon">📷</span>
                      <p>点击或拖拽上传图片</p>
                      <p class="upload-hint-sub">JPG / PNG / GIF &bull; 最大5MB</p>
                    </div>
                    <div v-if="uploadingImage" class="upload-loading">上传中...</div>
                  </div>
                  <input type="file" ref="fileInput" accept="image/*" @change="handleImageUpload" style="display:none">
                  <p class="upload-hint">或快速选择 emoji 图标：</p>
                  <div class="emoji-grid">
                    <span
                      v-for="emoji in commonEmojis"
                      :key="emoji"
                      :class="['emoji-item', { active: adminForm.image === emoji && !imagePreview }]"
                      @click="selectEmoji(emoji)"
                    >{{ emoji }}</span>
                  </div>
                </div>

                <div class="form-actions">
                  <button v-if="editingItem" class="cancel-btn" @click="cancelEdit">取消</button>
                  <button class="save-btn" @click="saveItem" :disabled="loading">
                    {{ loading ? '保存中...' : (editingItem ? '更新' : '添加') }}
                  </button>
                </div>
              </div>

              <!-- 菜品列表 -->
              <div class="admin-list-section">
                <h3>现有菜品 ({{ menuItems.length }})</h3>
                <div class="admin-list">
                  <div v-for="item in menuItems" :key="item.id" class="admin-list-item">
                    <div class="item-emoji">
                      <img v-if="item.image && item.image.startsWith('/uploads/')" :src="item.image" class="admin-thumb" :alt="item.name">
                      <span v-else>{{ item.image }}</span>
                    </div>
                    <div class="item-details">
                      <span class="item-name">{{ item.name }}</span>
                      <span class="item-category">{{ item.category }}</span>
                      <span v-if="item.ingredients" class="item-ingredients">原料：{{ item.ingredients }}</span>
                    </div>
                    <div class="item-actions">
                      <button class="edit-btn" @click="editItem(item)">编辑</button>
                      <button class="delete-btn" @click="deleteItem(item.id)">删除</button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </transition>
    </div>
  `
}).mount('#app');