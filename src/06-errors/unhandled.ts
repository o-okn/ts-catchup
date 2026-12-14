Promise.reject(new Error("nobody handles me"));

setTimeout(() => {
  console.log("not reached");
}, 10);
